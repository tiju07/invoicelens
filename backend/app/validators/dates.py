from datetime import date

from app.validators.checks import Check, failed, passed

GST_LAUNCH = date(2017, 7, 1)


def check(invoice_date: date, today: date) -> list[Check]:
    if invoice_date > today:
        return [failed("date.future", "invoice_date", f"{invoice_date} is in the future.")]
    if invoice_date < GST_LAUNCH:
        return [
            failed(
                "date.pre_gst",
                "invoice_date",
                f"{invoice_date} is before GST began on {GST_LAUNCH}.",
            )
        ]
    return [passed("date.range", "invoice_date", "Date is within the GST era and not in future")]
