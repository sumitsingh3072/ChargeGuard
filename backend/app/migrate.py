"""Brings the database up to date. Run before each deploy: uv run python -m app.migrate"""

import asyncio

from app import db


async def main() -> None:
    await db.start()
    await db.migrate()
    await db.stop()


if __name__ == "__main__":
    asyncio.run(main())
    print("The database is up to date.")
