"""Entry points on AWS Lambda. One image, two functions: `api` answers the website, `worker` runs jobs and the hourly check."""

import asyncio
import time

from mangum import Mangum

from app import db, hourly, jobs
from app.main import app

# One event loop for the life of the function, because the database pool belongs to it. Mangum uses the same one.
_loop = asyncio.new_event_loop()
asyncio.set_event_loop(_loop)
_loop.run_until_complete(db.start())
_web = Mangum(app, lifespan="off")  # Startup would run on every request.


def api(event: dict, context) -> dict:
    _loop.run_until_complete(db.refresh())
    return _web(event, context)


def worker(event: dict, context) -> None:
    """Called by a message in the queue, or by the hourly timer."""
    _loop.run_until_complete(_work("Records" not in event, time.monotonic() + context.get_remaining_time_in_millis() / 1000 - 20))


async def _work(check: bool, deadline: float) -> None:
    await db.refresh()
    await (hourly.run(deadline) if check else jobs.run_due(deadline))
    jobs.wake()
