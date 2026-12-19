from app import db, jobs


async def read(c, **blocks):
    return (await c.post("/v1/read", json=blocks)).json()


async def act(c, type, key=None, **fields):
    return await c.post("/v1/actions", json={"type": type, **fields}, headers={"Idempotency-Key": key} if key else {})


async def case(c, number, *extras):
    """Finds a dispute by order number and reads it in full."""
    found = (await read(c, disputes={"search": number}))["disputes"]["items"]
    id = next(d["id"] for d in found if d["order"] == number)
    return (await read(c, dispute={"id": id, "with": list(extras or ("draft", "proof", "history", "reasons"))}))["dispute"]


async def skip_wait():
    """Pretends the undo time and any retry wait are over."""
    async with db.connect() as conn:
        await conn.execute("update jobs set due_at = now() where state = 'waiting'")
        await conn.execute("update submissions set undo_until = now() - interval '1 second' where state = 'scheduled'")


async def run_jobs():
    await skip_wait()
    return await jobs.run_due()
