import hmac
import logging
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from urllib.parse import quote

from fastapi import Body, Depends, FastAPI, File, Form, Header, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app import actions, auth, db, files, hourly, jobs, sheets, webhooks
from app import read as reading
from app.config import settings
from app.errors import NOT_FOUND, Problem
from app.security import limit

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logging.getLogger("fontTools").setLevel(logging.WARNING)  # Writes a dozen lines for every PDF.
logging.getLogger("httpx").setLevel(logging.WARNING)  # Its lines would hold dispute ids.


@asynccontextmanager
async def lifespan(app: FastAPI):
    await db.start()
    jobs.wake()
    yield
    await jobs.stop()
    await db.stop()


app = FastAPI(title="ChargeGuard API", version="1.0.0", lifespan=lifespan, docs_url="/docs", redoc_url=None)
Store = Annotated[str, Depends(auth.current_store)]


@app.exception_handler(Problem)
async def on_problem(request: Request, e: Problem) -> JSONResponse:
    return JSONResponse(e.body(), e.status)


@app.exception_handler(RequestValidationError)
async def on_invalid(request: Request, e: RequestValidationError) -> JSONResponse:
    fields = {".".join(str(p) for p in x["loc"] if p != "body"): x["msg"] for x in e.errors()[:10]}
    return JSONResponse(Problem(422, "invalid", "Something in this request isn’t right.", fields).body(), 422)


@app.middleware("http")
async def guard(request: Request, call_next) -> Response:
    """Refuses changes sent from other websites, and bodies that are too large."""
    origin = request.headers.get("origin")
    if request.method == "POST" and origin and origin != settings().site_url.rstrip("/"):
        return JSONResponse(Problem(403, "wrong_site").body(), 403)
    size = request.headers.get("content-length", "0")
    if not size.isdigit() or int(size) > files.MOST_BYTES + 100_000:
        return JSONResponse(Problem(413, "too_large", "Files can be 5 MB at most.").body(), 413)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers.setdefault("Cache-Control", "no-store")
    return response


class BodyLimit:
    """Stops reading a body that grows past the limit without saying its size first."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        read = 0

        async def counted():
            nonlocal read
            message = await receive()
            read += len(message.get("body", b""))
            if read > files.MOST_BYTES + 100_000:
                raise Problem(413, "too_large", "Files can be 5 MB at most.")
            return message

        await self.app(scope, counted if scope["type"] == "http" else receive, send)


app.add_middleware(BodyLimit)


def ip_of(request: Request) -> str:
    """The visitor's address as Vercel reports it. It can be faked by calling this API directly, so limits also count per account and in total."""
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return (forwarded or (request.client.host if request.client else "unknown"))[:60]


@app.get("/health")
async def health() -> dict:
    async with db.connect() as conn:
        await conn.fetchval("select 1")
    return {"status": "ok"}


@app.post("/v1/auth")
async def sign_in(ask: Annotated[auth.AuthRequest, Body()], request: Request, response: Response) -> dict:
    return await auth.run(ask, request, response, ip_of(request))


@app.post("/v1/read")
async def read(ask: reading.ReadRequest, store: Store) -> dict:
    async with db.connect() as conn:
        return await reading.read(conn, store, ask)


@app.post("/v1/actions")
async def act(
    action: Annotated[actions.ActionRequest, Body()], store: Store, idempotency_key: Annotated[str | None, Header(max_length=80)] = None
) -> dict:
    async with db.transaction() as conn:
        answer = None
        if idempotency_key:
            # A second request with the same key waits here until the first one is saved, then gets the same answer.
            if not await conn.fetchval(
                "insert into answers (store_id, key) values ($1, $2) on conflict do nothing returning 1", store, idempotency_key
            ):
                answer = await conn.fetchval("select answer from answers where store_id = $1 and key = $2", store, idempotency_key)
        if answer is None:
            await limit(conn, f"actions:{store}", 300, 600)
            answer = _plain(await actions.ACTIONS[action.type](conn, store, action))
            if idempotency_key and action.type != "reset_demo":
                await conn.execute("update answers set answer = $3 where store_id = $1 and key = $2", store, idempotency_key, answer)
    jobs.wake()
    if action.read:
        async with db.connect() as conn:
            answer |= await reading.read(conn, store, action.read)
    return answer


def _plain(answer: dict) -> dict:
    return {k: v.isoformat() if hasattr(v, "isoformat") else v for k, v in answer.items()}


@app.post("/v1/files")
async def upload(
    store: Store,
    file: Annotated[UploadFile, File()],
    purpose: Annotated[Literal["proof", "orders"], Form()],
    dispute: Annotated[str, Form(max_length=40)] = "",
    name: Annotated[str, Form(max_length=120)] = "",
) -> dict:
    data = await file.read(files.MOST_BYTES + 1)
    if len(data) > files.MOST_BYTES:
        raise Problem(413, "too_large", "Files can be 5 MB at most.")
    file_name = (file.filename or "file").replace("\\", "/").rsplit("/", 1)[-1][-120:]
    if purpose == "orders":
        if b"\x00" in data[:4000]:
            raise Problem(422, "invalid", "This isn’t a CSV file. In Excel or Google Sheets, save or download it as CSV first.")
        check = sheets.check(data)
        async with db.transaction() as conn:
            id = await files.save(conn, store, file_name, "text/csv", data) if check["ok"] else None
        return {"file": id, "name": file_name, **check}
    kind = await files.check_proof(data)
    async with db.transaction() as conn:
        return await actions.attach(conn, store, dispute, name.strip() or file_name, file_name, kind, data)


@app.get("/v1/files/{id}")
async def download(id: str, store: Store) -> Response:
    async with db.connect() as conn:
        row = await conn.fetchrow("select name, type, body from files where id = $1 and store_id = $2", id, store)
    if not row:
        raise Problem(404, *NOT_FOUND)
    # The sandbox stops anything inside an uploaded file from acting as this site.
    headers = {
        "Content-Disposition": f"inline; filename*=UTF-8''{quote(row['name'])}",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; sandbox",
        "Cache-Control": "private, max-age=300",
    }
    return Response(row["body"], media_type=row["type"], headers=headers)


@app.post("/v1/webhooks/{service}/{connection}")
async def webhook(service: Literal["razorpay", "paypal"], connection: str, request: Request) -> dict:
    answer = await webhooks.receive(service, connection, request)
    jobs.wake()
    return answer


@app.post("/v1/jobs/run")
async def run_jobs(authorization: Annotated[str, Header()] = "") -> dict:
    if not hmac.compare_digest(authorization.encode(), f"Bearer {settings().job_secret}".encode()):
        raise Problem(401, "signed_out")
    return await hourly.run()
