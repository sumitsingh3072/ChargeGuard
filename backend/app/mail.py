import httpx

from app.config import settings

# Tests swap this to catch outgoing mail.
transport: httpx.AsyncBaseTransport | None = None


def can_send() -> bool:
    return bool(settings().resend_api_key)


async def send(to: str, subject: str, text: str, key: str | None = None) -> None:
    """Sends one email through Resend. Raises when it fails, so the job can try again."""
    headers = {"Authorization": f"Bearer {settings().resend_api_key}", **({"Idempotency-Key": key} if key else {})}
    async with httpx.AsyncClient(timeout=15, transport=transport) as http:
        answer = await http.post(
            "https://api.resend.com/emails",
            headers=headers,
            json={"from": settings().mail_from, "to": [to], "subject": subject, "text": text},
        )
        answer.raise_for_status()
