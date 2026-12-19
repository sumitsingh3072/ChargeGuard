"""What one piece of proof says, as plain data. The screens, the packet and the AI all read the same thing."""

from app.money import show
from app.playbook import Order, long_date, policy_of

PHOTOS = ("image/jpeg", "image/png", "image/webp")


def exhibit(d: dict, p: dict, order: Order | None, policies: dict[str, str], file: dict | None = None) -> dict:
    head = {"id": p["id"], "name": p["name"], "source": p["source"]}
    if file:
        kind = "image" if file["type"] in PHOTOS else "file"
        return {
            **head,
            "kind": kind,
            "file": {"name": file["name"], "type": file["type"], "size": file["size"], "url": f"/v1/files/{file['id']}"},
        }

    name = p["name"].lower()
    if policy := policy_of(name):
        return {**head, "kind": "policy", "text": policies.get(policy) or "No text saved for this policy."}

    if d["sample"] and not order:
        if "door photo" in name:
            return {**head, "kind": "photo_sample"}
        if "tracking" in name:
            return {
                **head,
                "kind": "tracking",
                "steps": [
                    "Delivered to the address on the order",
                    "Out for delivery",
                    "Arrived in the customer’s city",
                    "Collected from your store",
                ],
            }
        if "messages" in name:
            reply = "Sorry to hear that. We can look into it today. Could you send us a photo?"
            return {**head, "kind": "messages", "messages": [{"from": "customer", "text": d["claim"]}, {"from": "store", "text": reply}]}

    rows = [("Order", f"#{d['number']}"), ("Customer", d["customer"]), ("Amount", show(d["amount"], d["currency"]))]
    if order and p["source"] != d["gateway"]:
        rows += [
            ("Item", order.item),
            ("Sold on", order.ordered_on and long_date(order.ordered_on)),
            ("Courier", order.courier),
            ("Tracking number", order.tracking),
        ]
    if d["payment"] and p["source"] == d["gateway"]:
        rows += d["payment"].items()
    else:
        rows.append(("Paid through", d["gateway"]))
    rows.append(("Dispute opened", long_date(d["opened_at"])))
    return {**head, "kind": "record", "rows": [[a, b] for a, b in rows if b]}


def as_text(x: dict) -> str:
    """The words in an exhibit, for the AI to quote from."""
    match x["kind"]:
        case "policy":
            return x["text"]
        case "tracking":
            return "\n".join(x["steps"])
        case "messages":
            return "\n".join(f"{m['from']}: {m['text']}" for m in x["messages"])
        case "record":
            return "\n".join(f"{a}: {b}" for a, b in x["rows"])
        case _:
            return ""
