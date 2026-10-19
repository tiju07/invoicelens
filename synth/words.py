"""Amounts in words with Indian grouping (thousand, lakh, crore)."""

from decimal import Decimal

_ONES = [
    "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen",
    "Nineteen",
]  # fmt: skip
_TENS = ["_", "_", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]


def _below_100(n: int) -> str:
    if n < 20:
        return _ONES[n]
    return _TENS[n // 10] + ("" if n % 10 == 0 else " " + _ONES[n % 10])


def _below_1000(n: int) -> str:
    hundreds, rest = divmod(n, 100)
    parts = [f"{_ONES[hundreds]} Hundred"] if hundreds else []
    if rest:
        parts.append(_below_100(rest))
    return " ".join(parts)


def integer_words(n: int) -> str:
    """1,23,45,678 -> 'One Crore Twenty Three Lakh Forty Five Thousand Six Hundred ...'."""
    if n == 0:
        return "Zero"
    crore, n = divmod(n, 10_000_000)
    lakh, n = divmod(n, 100_000)
    thousand, n = divmod(n, 1000)
    parts = []
    if crore:
        parts.append(f"{integer_words(crore)} Crore")
    if lakh:
        parts.append(f"{_below_100(lakh)} Lakh")
    if thousand:
        parts.append(f"{_below_100(thousand)} Thousand")
    if n:
        parts.append(_below_1000(n))
    return " ".join(parts)


def rupees_in_words(amount: Decimal, style: int = 0) -> str:
    """Spell an amount the way Indian invoices do; `style` picks one of the common phrasings."""
    rupees = int(amount)
    paise = int((amount - rupees) * 100)
    body = integer_words(rupees)
    tail = f" and {_below_100(paise)} Paise" if paise else ""
    phrasings = [
        f"Rupees {body}{tail} Only",
        f"Indian Rupees {body}{tail} Only",
        f"INR {body}{tail} Only",
        f"Rupees {body}{tail} Only".upper(),
    ]
    return phrasings[style % len(phrasings)]
