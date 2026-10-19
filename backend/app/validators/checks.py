from enum import StrEnum

from pydantic import BaseModel


class Severity(StrEnum):
    error = "error"  # the invoice is inconsistent; route to review
    warning = "warning"  # unusual but legal (reverse charge, export, SEZ); worth a look


class Check(BaseModel):
    code: str
    ok: bool
    severity: Severity = Severity.error
    field: str | None = None
    message: str


def passed(code: str, field: str | None, message: str) -> Check:
    return Check(code=code, ok=True, field=field, message=message)


def failed(
    code: str, field: str | None, message: str, severity: Severity = Severity.error
) -> Check:
    return Check(code=code, ok=False, field=field, message=message, severity=severity)
