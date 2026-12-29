"""A small job queue in PostgreSQL. Jobs are saved in the same transaction as the change that needs them, and run inside this service.

On AWS a frozen function can't run anything later, so `wake` sends a message instead and the worker function (app/aws.py) runs what is due.
The table stays the truth: a lost message only means the hourly check picks the job up."""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from datetime import timedelta
from functools import lru_cache

import boto3

from app.config import settings
from app.db import Conn, connect

log = logging.getLogger(__name__)

WAITS = [30, 120, 600, 3600, 10_800]  # Seconds before each new try.
AT_ONCE = 3
LEASE = timedelta(minutes=3)
TIME_LIMIT = 170

Handler = Callable[[dict], Awaitable[None]]
_handlers: dict[str, Handler] = {}
_gives_up: dict[str, Handler] = {}
_running: set[asyncio.Task] = set()
_timer: asyncio.TimerHandle | None = None
_delays: set[int] = set()  # When the jobs added since the last `wake` are due, in seconds.


class GiveUp(Exception):
    """Trying again won't help."""


def handles(kind: str):
    def add_handler(run: Handler) -> Handler:
        _handlers[kind] = run
        return run

    return add_handler


def gives_up(kind: str):
    """Runs after the last try, to leave the case in a state the owner can act on."""

    def add_handler(run: Handler) -> Handler:
        _gives_up[kind] = run
        return run

    return add_handler


async def add(conn: Conn, kind: str, payload: dict, store: str | None = None, after: int = 0) -> int:
    _delays.add(after)
    return await conn.fetchval(
        "insert into jobs (store_id, kind, payload, due_at) values ($1, $2, $3, now() + make_interval(secs => $4)) returning id",
        store,
        kind,
        payload,
        after,
    )


async def _claim() -> dict | None:
    """Takes one due job. A job left running by a crash is free again after its lease."""
    async with connect() as conn:
        row = await conn.fetchrow(
            """update jobs set state = 'running', tries = tries + 1, locked_until = now() + $1
               where id = (select id from jobs where (state = 'waiting' and due_at <= now()) or (state = 'running' and locked_until < now())
                           order by due_at for update skip locked limit 1)
               returning *""",
            LEASE,
        )
    return dict(row) if row else None


async def _finish(job: dict, state: str, error: str | None = None, wait: int = 0) -> None:
    async with connect() as conn:
        await conn.execute(
            "update jobs set state = $2, error = $3, locked_until = null, due_at = now() + make_interval(secs => $4) where id = $1 and tries = $5",
            job["id"],
            state,
            error,
            wait,
            job["tries"],
        )


async def _run(job: dict) -> None:
    try:
        async with asyncio.timeout(TIME_LIMIT):
            await _handlers[job["kind"]](job)
    except Exception as e:
        last = isinstance(e, GiveUp) or job["tries"] > len(WAITS)
        log.warning(
            "Job %s %s failed on try %s: %s", job["id"], job["kind"], job["tries"], type(e).__name__, exc_info=not isinstance(e, GiveUp)
        )
        if not last:
            _delays.add(WAITS[job["tries"] - 1])
            return await _finish(job, "waiting", str(e)[:500], WAITS[job["tries"] - 1])
        if job["kind"] in _gives_up:
            await _gives_up[job["kind"]]({**job, "exception": e})
        return await _finish(job, "failed", str(e)[:500])
    await _finish(job, "done")


async def run_due(deadline: float | None = None) -> int:
    """Runs everything that is due now, one after another. `deadline` is a time.monotonic() value: a job that may not finish by then is left."""
    done = 0
    while True:
        if deadline and time.monotonic() + TIME_LIMIT > deadline:
            _delays.add(0)
            return done
        if not (job := await _claim()):
            _delays.discard(0)
            return done
        await _run(job)
        done += 1


async def _work() -> None:
    try:
        await run_due()
        async with connect() as conn:
            wait = await conn.fetchval("select extract(epoch from min(due_at) - now())::float from jobs where state = 'waiting'")
        if wait is not None:
            wake(max(0.05, wait))
    except Exception:
        log.exception("The job runner stopped. The next call starts it again.")


@lru_cache
def _sqs():
    return boto3.client("sqs")


def _announce() -> None:
    """One message for each moment a new job is due. The change is already saved, so a failure here must not look like one."""
    delays = [d for d in _delays if d <= 900]  # SQS waits 15 minutes at most. The hourly check covers the rest.
    _delays.clear()
    for delay in delays:
        try:
            # A second extra, so the job is surely due when the message arrives.
            _sqs().send_message(QueueUrl=settings().sqs_queue_url, MessageBody="{}", DelaySeconds=min(delay and delay + 1, 900))
        except Exception:
            log.exception("The worker could not be told about a job. The hourly check runs it.")


def wake(after: float = 0) -> None:
    """Starts the runner now or later. Nothing polls in between, so the host can sleep."""
    global _timer
    if settings().sqs_queue_url:
        return _announce()
    loop = asyncio.get_running_loop()
    if after > 0:
        if after > 900:
            return  # The hourly check covers it.
        if _timer and not _timer.cancelled() and _timer.when() > loop.time():
            if _timer.when() <= loop.time() + after:
                return
            _timer.cancel()
        _timer = loop.call_later(after, wake)
        return
    if len(_running) < AT_ONCE:
        task = loop.create_task(_work())
        _running.add(task)
        task.add_done_callback(_running.discard)


async def stop() -> None:
    """Lets running jobs finish before the service shuts down."""
    if _timer:
        _timer.cancel()
    if _running:
        await asyncio.wait(_running, timeout=20)
