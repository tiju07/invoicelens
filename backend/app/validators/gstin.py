"""GSTIN format and mod-36 check character."""

import re

from app.validators.checks import Check, failed, passed
from app.validators.state_codes import GSTIN_STATE_CODES

CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
# 2-digit state + PAN (5 letters, 4 digits, 1 letter) + entity number + 'Z' by convention + check.
GSTIN_RE = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")


def check_char(first14: str) -> str:
    """Mod-36 check char: factor 1 at even 0-based index, 2 at odd; add quotient + remainder."""
    total = 0
    for i, ch in enumerate(first14):
        p = CHARSET.index(ch) * (1 if i % 2 == 0 else 2)
        total += p // 36 + p % 36
    return CHARSET[(36 - total % 36) % 36]


def is_valid(gstin: str) -> bool:
    return (
        bool(GSTIN_RE.match(gstin))
        and gstin[:2] in GSTIN_STATE_CODES
        and check_char(gstin[:14]) == gstin[14]
    )


def check(gstin: str | None, field: str) -> list[Check]:
    if gstin is None:
        return []
    g = gstin.strip().upper()
    if not GSTIN_RE.match(g):
        return [
            failed(
                "gstin.format",
                field,
                f"{gstin!r} is not a GSTIN: expected 2-digit state code, 10-char PAN, "
                "entity number, 'Z' and a check character (15 characters).",
            )
        ]
    out = [passed("gstin.format", field, "15-character GSTIN pattern")]
    if g[:2] in GSTIN_STATE_CODES:
        out.append(passed("gstin.state_code", field, f"State code {g[:2]} exists"))
    else:
        out.append(
            failed("gstin.state_code", field, f"State code {g[:2]} is not a GST state code.")
        )
    expected = check_char(g[:14])
    if expected == g[14]:
        out.append(passed("gstin.checksum", field, "Check character matches"))
    else:
        out.append(
            failed(
                "gstin.checksum",
                field,
                f"Check character is {g[14]!r} but the first 14 characters imply {expected!r}; "
                "a character was probably misread.",
            )
        )
    return out
