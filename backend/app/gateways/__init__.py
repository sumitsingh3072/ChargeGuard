from app.gateways.base import Case, Gateway, GatewayError, Reply
from app.gateways.paypal import PayPal
from app.gateways.razorpay import Razorpay

__all__ = ["GATEWAYS", "REAL", "Case", "Gateway", "GatewayError", "Reply", "SampleGateway", "open_gateway"]

GATEWAYS = ("Razorpay", "Stripe", "PayPal", "PhonePe")
REAL: dict[str, type] = {"Razorpay": Razorpay, "PayPal": PayPal}


class SampleGateway:
    """Stands in for any gateway in the demo. Nothing leaves the server."""

    limit_mb = 4
    most_text = 2000

    def __init__(self, name: str):
        self.name = name

    async def check(self) -> None: ...

    async def list_open(self) -> list[str]:
        return []

    async def fetch(self, external_id: str) -> Case:
        raise GatewayError("Sample cases have nothing to fetch.", refused=True)

    async def send(self, external_id: str, reply: Reply) -> None: ...

    async def accept(self, external_id: str) -> None: ...


def open_gateway(name: str, keys: dict | None) -> Gateway:
    return REAL[name](keys) if keys else SampleGateway(name)
