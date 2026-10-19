import re

from app.validators.checks import Check, Severity, failed, passed

_DIGITS = re.compile(r"^\d+$")


def check(code: str | None, field: str) -> list[Check]:
    """HSN (goods) / SAC (services): digits only, 4, 6 or 8 long. SAC codes start with 99."""
    if code is None:
        return [failed("hsn.missing", field, "No HSN/SAC code.", Severity.warning)]
    c = code.replace(" ", "")
    if not _DIGITS.match(c) or len(c) not in {4, 6, 8}:
        return [failed("hsn.format", field, f"{code!r} is not a 4, 6 or 8 digit HSN/SAC code.")]
    return [passed("hsn.format", field, "HSN/SAC is 4, 6 or 8 digits")]
