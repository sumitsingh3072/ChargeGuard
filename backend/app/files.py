"""Uploads. Files live in PostgreSQL: they are 4 MB at most, few per store, and this keeps hosting to one service and one database."""

import asyncio
import io
import logging

from PIL import Image
from pypdf import PdfReader, PdfWriter

from app.db import Conn, new_id
from app.errors import Problem

log = logging.getLogger(__name__)

MOST_BYTES = 4 * 1024 * 1024  # Lambda takes 6 MB per request, and files grow by a third on the way in.
MOST_PER_STORE = 25 * 1024 * 1024
MOST_IN_ALL = 150 * 1024 * 1024  # A free Neon project holds 500 MB.
Image.MAX_IMAGE_PIXELS = 50_000_000

_STARTS = [(b"\xff\xd8\xff", "image/jpeg"), (b"\x89PNG\r\n\x1a\n", "image/png"), (b"%PDF-", "application/pdf")]


def type_of(data: bytes) -> str | None:
    """Reads the type from the content. What the browser claims is not trusted."""
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return next((kind for start, kind in _STARTS if data.startswith(start)), None)


def _opens(data: bytes, kind: str) -> bool:
    try:
        if kind == "application/pdf":
            pdf = PdfReader(io.BytesIO(data))
            return not pdf.is_encrypted and 0 < len(pdf.pages) <= 100
        Image.open(io.BytesIO(data)).verify()
        return True
    except Exception:  # Broken files raise many different errors.
        return False


async def check_proof(data: bytes) -> str:
    kind = type_of(data)
    if not kind:
        raise Problem(422, "invalid", "Choose a photo (JPG, PNG or WebP) or a PDF.")
    if not await asyncio.to_thread(_opens, data, kind):
        raise Problem(422, "invalid", "This file can’t be opened. It may be damaged or locked with a password.")
    return kind


async def save(conn: Conn, store: str, name: str, kind: str, data: bytes) -> str:
    used = await conn.fetchval("select coalesce(sum(size), 0) from files where store_id = $1", store)
    if used + len(data) > MOST_PER_STORE:
        raise Problem(413, "store_full", "This store is out of space for files.")
    if await conn.fetchval("select coalesce(sum(size), 0) from files") + len(data) > MOST_IN_ALL:
        raise Problem(413, "full", "ChargeGuard is out of space for files right now. Try again tomorrow.")
    file = new_id("fil")
    await conn.execute(
        "insert into files (id, store_id, name, type, size, body) values ($1, $2, $3, $4, $5, $6)", file, store, name, kind, len(data), data
    )
    return file


def _smaller(data: bytes, kind: str) -> tuple[bytes, str]:
    out = io.BytesIO()
    if kind == "application/pdf":
        pdf = PdfWriter(clone_from=PdfReader(io.BytesIO(data)))
        for page in pdf.pages:
            for image in page.images:
                image.replace(image.image.convert("RGB"), quality=60)
            page.compress_content_streams()
        pdf.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
        pdf.write(out)
        return out.getvalue(), kind
    image = Image.open(io.BytesIO(data))
    image.thumbnail((1800, 1800))
    image.convert("RGB").save(out, "JPEG", quality=75, optimize=True)
    return out.getvalue(), "image/jpeg"


async def shrink(data: bytes, kind: str) -> tuple[bytes, str]:
    try:
        return await asyncio.to_thread(_smaller, data, kind)
    except Exception:  # Some PDFs hold pictures that can't be rewritten. The caller sees that the size didn't change.
        log.warning("A file could not be made smaller", exc_info=True)
        return data, kind
