"""The shape every gateway is turned into. The rest of the app only knows these types."""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Protocol

import httpx


class GatewayError(Exception):
    """`refused` means the gateway said no, so trying again won't help."""

    def __init__(self, message: str, refused: bool = False, field: str | None = None):
        super().__init__(message)
        self.message, self.refused, self.field = message, refused, field


@dataclass
class Case:
    external_id: str
    number: str
    customer: str
    reason: str | None
    claim: str
    amount: int
    currency: str
    stage: str  # open, bank or closed
    opened_at: datetime
    reply_by: datetime | None = None
    outcome: str | None = None  # Won, Lost or Closed
    email: str | None = None
    phone: str | None = None
    payment: dict = field(default_factory=dict)
    again: bool = False  # The bank has reopened a decided case.


@dataclass
class Reply:
    text: str
    reason: str
    packet: bytes
    courier: str | None = None
    tracking: str | None = None


class Gateway(Protocol):
    name: str
    limit_mb: int  # Largest file it takes
    most_text: int  # Longest reply it takes

    async def check(self) -> None:
        """Raises GatewayError when the keys don't work."""

    async def list_open(self) -> list[str]:
        """Ids of disputes that may need a reply."""

    async def fetch(self, external_id: str) -> Case: ...

    async def send(self, external_id: str, reply: Reply) -> None: ...

    async def accept(self, external_id: str) -> None: ...


# Tests swap this for a fake gateway.
transport: httpx.AsyncBaseTransport | None = None


def client(**options) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=15, transport=transport, **options)


async def call(http: httpx.AsyncClient, name: str, method: str, path: str, **options) -> dict:
    """One request, with failures turned into words the owner can act on."""
    try:
        answer = await http.request(method, path, **options)
    except httpx.HTTPError as e:
        raise GatewayError(f"We couldn’t reach {name}.") from e
    if answer.status_code in (401, 403):
        raise GatewayError(f"{name} didn’t accept the saved keys.", refused=True)
    if answer.status_code == 429 or answer.status_code >= 500:
        raise GatewayError(f"{name} is having trouble right now.")
    if answer.status_code >= 400:
        raise GatewayError(_reason(answer) or f"{name} turned this down.", refused=True)
    return answer.json() if answer.content else {}


def _reason(answer: httpx.Response) -> str | None:
    try:
        body = answer.json()
    except ValueError:
        return None
    if not isinstance(body, dict):
        return None
    inner = body["error"].get("description") if isinstance(body.get("error"), dict) else None
    details = body.get("details")
    detail = details[0].get("description") if isinstance(details, list) and details and isinstance(details[0], dict) else None
    text = inner or detail or body.get("message")
    return text[:300] if isinstance(text, str) else None


def from_unix(seconds: int | None) -> datetime | None:
    return datetime.fromtimestamp(seconds, UTC) if seconds else None
