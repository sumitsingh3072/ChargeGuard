"""What each kind of dispute needs: the proof to collect, and a plain first reply built from known facts."""

import re
from dataclasses import dataclass, field
from datetime import date, datetime

STORES = ("Shopify", "WooCommerce", "Spreadsheet")

# kind says where the proof comes from: store, courier, policy, gateway or upload
PLAYBOOK: dict[str, dict] = {
    "Item not received": {
        "hint": "They say it never arrived",
        "proof": [("Invoice", "store"), ("Tracking history", "courier"), ("Shipping policy", "policy")],
        "draft": "The courier’s tracking history shows this order was delivered to the customer’s address.",
        "closing": "",
    },
    "Not as described": {
        "hint": "They got something different",
        "proof": [("Product page", "store"), ("Return policy", "policy"), ("Photo of the packed item", "upload")],
        "draft": "The item sent matches the product page the customer ordered from. Our return policy was open to them and they did not use it.",
        "closing": "The item sent is the one the customer ordered.",
    },
    "Not authorised": {
        "hint": "They say it wasn’t them",
        "proof": [("Payment verification", "gateway"), ("Matching address", "store"), ("Tracking history", "courier")],
        "draft": "The payment passed the bank’s own verification, and the order went to the address on the customer’s account.",
        "closing": "The payment records from the gateway are attached.",
    },
    "Charged twice": {
        "hint": "They see two payments",
        "proof": [("Both payment records", "gateway"), ("Both invoices", "store")],
        "draft": "The two payments belong to two separate orders. Both invoices are attached.",
        "closing": "The records for both payments are attached.",
    },
    "Subscription cancelled": {
        "hint": "They wanted to stop paying",
        "proof": [("Accepted terms", "policy"), ("Billing history", "gateway"), ("Cancellation log", "upload")],
        "draft": "The customer accepted the renewal terms at checkout, and the billing history shows no cancellation before the renewal date.",
        "closing": "The customer accepted monthly renewal at checkout.",
    },
    "Refund not received": {
        "hint": "They expected money back",
        "proof": [("Refund record", "upload"), ("Refund policy", "policy"), ("Payment record", "gateway")],
        "draft": "Add the refund record if the refund was paid, or accept the loss.",
        "closing": "No refund record was found for this order. Add the record if the refund was paid, or accept the loss.",
    },
}

POLICIES = [("refunds", "Refunds and returns"), ("shipping", "Shipping"), ("cancellations", "Cancellations"), ("terms", "Terms of sale")]

ORDER_NOTE = "Add the order details and we’ll write the reply."

# Which policy a piece of proof is taken from. Used in SQL too, so it stays a plain pattern.
POLICY_MATCH = {"refunds": "refund policy|return policy", "shipping": "shipping", "cancellations": "cancellation policy", "terms": "terms"}


def policy_of(proof_name: str) -> str | None:
    return next((id for id, pattern in POLICY_MATCH.items() if re.search(pattern, proof_name, re.I)), None)


@dataclass
class Order:
    number: str
    item: str | None = None
    ordered_on: date | None = None
    courier: str | None = None
    tracking: str | None = None
    amount: int | None = None
    customer: str | None = None
    email: str | None = None
    phone: str | None = None
    source: str = "Spreadsheet"


@dataclass
class Facts:
    """Everything known about a case when its checklist is made."""

    reason: str
    gateway: str
    sample: bool = False
    store: str | None = None
    order: Order | None = None
    payment: dict | None = None
    policies: dict[str, str] = field(default_factory=dict)


def _from_sample_store(name: str, store: str | None) -> dict:
    """Sample cases behave as if the connected store had the order."""
    if not store or (store == "Spreadsheet" and name == "Product page"):
        return {"name": name, "source": "Your upload", "found": False}
    if store == "Spreadsheet":
        name = name.replace("invoices", "order records").replace("Invoice", "Order record")
    return {"name": name, "source": store, "found": True}


def checklist(facts: Facts) -> list[dict]:
    """The proof this case needs, and which of it is already there."""
    items = []
    order = facts.order
    if order:
        items.append({"name": "Order details" if order.source == "You" else "Order record", "source": order.source, "found": True})
    for name, kind in PLAYBOOK[facts.reason]["proof"]:
        if kind == "policy":
            items.append({"name": name, "source": "Your policies", "found": bool(facts.policies.get(policy_of(name) or ""))})
        elif kind == "gateway":
            items.append(
                {"name": name if facts.sample else "Payment record", "source": facts.gateway, "found": facts.sample or bool(facts.payment)}
            )
        elif kind == "courier" and (facts.sample or order):
            known = bool(order.tracking) if order else bool(facts.store)
            items.append(
                {
                    "name": name if not order or not known else "Tracking number",
                    "source": "Courier" if known else "Your upload",
                    "found": known,
                }
            )
        elif kind == "store" and order and re.search("invoice|address", name, re.I):
            continue  # The order details already cover it.
        elif kind == "store" and facts.sample:
            items.append(_from_sample_store(name, facts.store))
        else:
            items.append({"name": name, "source": "Your upload", "found": False})
    return items


def fit_sample(d: dict, store: str | None) -> dict:
    """Samples are written for Shopify. This is the same case with another store connected, or with none."""
    replied = d["stage"] != "open" or d.get("flag") in ("more", "again")
    proof = []
    for p in d["proof"]:
        if p["source"] == "Shopify":
            fitted = _from_sample_store(p["name"], store)
            proof.append({**p, **fitted, "found": p["found"] if store and fitted["found"] else replied and p["found"]})
        elif p["source"] == "Courier" and not store:
            proof.append({**p, "source": "Your upload", "found": replied and p["found"]})
        else:
            proof.append(p)
    if replied or d.get("flag") == "unclear":
        return {**d, "proof": proof}
    if not store:
        return {**d, "proof": [{**p, "size": 0} for p in proof], "draft": "", "flag": "order", "note": ORDER_NOTE}
    if any(p["name"] == "Product page" and not p["found"] for p in proof):
        text = "Add the product page to show what the customer ordered. The return policy was open to them, and they did not use it."
        return {**d, "proof": proof, "draft": text}
    return {**d, "proof": proof}


def long_date(d: date | datetime) -> str:
    return f"{d.day} {d:%B}"


def plain_reply(facts: Facts) -> str:
    """A reply that states only known facts. Used when no AI key is set, or when the AI answer can't be trusted."""
    order, play = facts.order, PLAYBOOK[facts.reason]
    if not order:
        return play["draft"] if facts.sample else ""
    start = f"The customer bought {order.item}" if order.item else f"The customer placed order #{order.number}"
    when = f" on {long_date(order.ordered_on)}" if order.ordered_on else ""
    sent = f" It was sent{f' with {order.courier}' if order.courier else ''}, tracking number {order.tracking}." if order.tracking else ""
    end = play["closing"]
    if facts.reason == "Item not received":
        end = (
            "The tracking details are attached." if order.tracking else "Add the tracking history or a delivery photo before you send this."
        )
    return f"{start}{when}.{sent} {end}".strip()


# Gateways use hundreds of reason codes. These words cover the ones they document.
_REASONS = [
    ("Refund not received", r"credit.?not.?processed|refund|credit_not"),
    ("Subscription cancelled", r"recurring|subscription|cancel"),
    ("Charged twice", r"duplicate|twice|paid.?by.?other|payment_by_other|incorrect_amount|incorrect.?amount"),
    ("Item not received", r"not.?received|not.?provided|non.?receipt|not.?delivered|undelivered"),
    ("Not as described", r"not.?as.?described|defective|quality|counterfeit|not.?match"),
    ("Not authorised", r"fraud|unauthori[sz]ed|not.?authori[sz]ed|no.?cardholder|not.?recogni[sz]ed"),
]


def reason_from(text: str) -> str | None:
    return next((name for name, pattern in _REASONS if re.search(pattern, text, re.I)), None)
