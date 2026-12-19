"""Reads an orders file exported from any store."""

import csv
import io
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

# Name shown to the owner, where it is saved, pattern for the heading, and whether it is needed.
COLUMNS = [
    ("Order number", "number", r"^(order|order (number|no\.?|id)|name|id)$", True),
    ("Amount", "amount", r"^(amount|total|order total|price|grand total)$", True),
    ("Email or phone", "contact", r"(e-?mail|phone|mobile|contact)", True),
    ("Order date", "ordered_on", r"date|created", False),
    ("Tracking number", "tracking", r"tracking|awb", False),
]
_EXTRA = [("customer", r"customer|buyer"), ("courier", r"courier|carrier"), ("item", r"^(item|product|lineitem name|product name)s?$")]
MOST_ROWS = 10_000


def rows_of(data: bytes) -> list[list[str]]:
    text = data.decode("utf-8-sig", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
    first = text.split("\n", 1)[0]
    gap = max(",;\t", key=first.count)
    return [[c.strip() for c in row] for row in csv.reader(io.StringIO(text), delimiter=gap) if any(c.strip() for c in row)]


def _heads(row: list[str]) -> list[str]:
    return [re.sub(r"\s+", " ", re.sub(r"[_#]", " ", h.lower())).strip() for h in row]


def check(data: bytes) -> dict:
    """Says which columns the file has, before anything is saved."""
    head, *rows = rows_of(data) or [[]]
    heads = _heads(head)
    found = {name: any(re.search(pattern, h) for h in heads) for name, _, pattern, _ in COLUMNS}
    ok = bool(rows) and len(rows) <= MOST_ROWS and all(found[name] for name, _, _, needed in COLUMNS if needed)
    return {"orders": len(rows), "found": [n for n in found if found[n]], "missing": [n for n in found if not found[n]], "ok": ok}


def _amount(text: str) -> int | None:
    digits = re.sub(r"[^\d.]", "", text)
    try:
        return int(Decimal(digits) * 100) if digits else None
    except InvalidOperation:
        return None


def _date(text: str) -> date | None:
    for shape in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d %b %Y", "%d %B %Y"):
        try:
            return datetime.strptime(text[:10] if shape == "%Y-%m-%d" else text, shape).date()
        except ValueError:
            continue
    return None


def orders(data: bytes) -> list[dict]:
    head, *rows = rows_of(data)
    heads = _heads(head)

    def column(pattern: str) -> int | None:
        return next((i for i, h in enumerate(heads) if re.search(pattern, h)), None)

    at = {field: column(pattern) for _, field, pattern, _ in COLUMNS} | {field: column(pattern) for field, pattern in _EXTRA}
    at |= {"email": column("e-?mail"), "phone": column("phone|mobile")}

    result = {}
    for row in rows:
        get = {field: (row[i] if i is not None and i < len(row) else "") for field, i in at.items()}
        number = get["number"].lstrip("#")
        if number:
            result[number] = {
                "number": number,
                "amount": _amount(get["amount"]),
                "ordered_on": _date(get["ordered_on"]),
                "email": get["email"].lower() or (get["contact"].lower() if "@" in get["contact"] else None),
                "phone": get["phone"] or None,
                "customer": get["customer"] or None,
                "item": get["item"] or None,
                "courier": get["courier"] or None,
                "tracking": get["tracking"] or None,
            }
    return list(result.values())
