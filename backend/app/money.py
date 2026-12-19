from decimal import Decimal

_NO_DECIMALS = {"JPY", "KRW", "VND", "CLP", "ISK", "HUF", "TWD"}
_SIGNS = {"INR": "₹", "USD": "$", "EUR": "€", "GBP": "£"}


def _places(currency: str) -> int:
    return 0 if currency in _NO_DECIMALS else 2


def to_minor(value: str, currency: str) -> int:
    """ "128.00" in USD becomes 12800."""
    return int((Decimal(value) * 10 ** _places(currency)).to_integral_value())


def show(amount: int, currency: str) -> str:
    places = _places(currency)
    whole, rest = divmod(amount, 10**places)
    digits = f"{whole:,}"
    if currency == "INR" and whole >= 1000:
        head, tail = str(whole)[:-3], str(whole)[-3:]
        pairs = []
        while head:
            pairs.insert(0, head[-2:])
            head = head[:-2]
        digits = ",".join([*pairs, tail])
    tail = f".{rest:0{places}d}" if places and (rest or currency != "INR") else ""
    sign = _SIGNS.get(currency)
    return f"{sign}{digits}{tail}" if sign else f"{currency} {digits}{tail}"
