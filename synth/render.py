"""Render a synthetic invoice: Jinja2 HTML -> PDF (headless Chromium) -> PNG pages (pdfium)."""

from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

import pypdfium2 as pdfium
from app.schemas.gst_invoice import LineItem
from jinja2 import Environment, FileSystemLoader, StrictUndefined
from playwright.sync_api import Browser

from fonts import ensure_fonts
from invoice_data import Doc, qr_data_uri

TEMPLATES_DIR = Path(__file__).parent / "templates"


def inr(value: Decimal | int | None, symbol: str = "", dp: int = 2) -> str:
    """Indian digit grouping: 1234567.8 -> 12,34,567.80."""
    if value is None:
        return ""
    v = Decimal(value)
    sign = "-" if v < 0 else ""
    whole, frac = f"{abs(v):.{dp}f}".split(".") if dp else (f"{abs(v):.0f}", "")
    head, tail = whole[:-3], whole[-3:]
    groups: list[str] = []
    while len(head) > 2:
        groups.insert(0, head[-2:])
        head = head[:-2]
    if head:
        groups.insert(0, head)
    grouped = ",".join([*groups, tail]) if groups else tail
    return f"{sign}{symbol}{grouped}{'.' + frac if frac else ''}"


def num(value: Decimal | None) -> str:
    """Quantities: 6 -> '6', 1250.5 -> '1,250.500'."""
    if value is None:
        return ""
    return inr(value, dp=0) if value == value.to_integral() else inr(value, dp=3)


def pct(value: Decimal | None, dp: int = 0) -> str:
    if value is None:
        return ""
    return f"{value:.{dp}f}%"


def fmt_date(value: date | datetime | None, fmt: str = "%d-%m-%Y") -> str:
    if value is None:
        return ""
    if fmt == "ordinal":
        day = value.day
        suffix = "th" if 11 <= day <= 13 else {1: "st", 2: "nd", 3: "rd"}.get(day % 10, "th")
        return f"{day}{suffix} {value:%B %Y}"
    return value.strftime(fmt)


def pos(text: str | None, style: int = 0) -> str:
    """Place of supply printed several ways: '29-Karnataka', 'Karnataka (29)', ..."""
    if not text:
        return ""
    code, name = text.split("-", 1)
    return [
        f"{code}-{name}",
        f"{name} ({code})",
        f"{name.upper()}, Code: {code}",
        f"{name} - {code}",
        name,
    ][style % 5]


def hsn_summary(lines: list[LineItem]) -> list[dict[str, Any]]:
    rows: dict[tuple[str | None, Decimal | None], dict[str, Any]] = defaultdict(
        lambda: {
            "taxable": Decimal(0),
            "cgst": Decimal(0),
            "sgst": Decimal(0),
            "igst": Decimal(0),
            "cess": Decimal(0),
        }
    )
    for li in lines:
        r = rows[(li.hsn_sac, li.gst_rate)]
        r["taxable"] += li.taxable_value
        r["cgst"] += li.cgst
        r["sgst"] += li.sgst
        r["igst"] += li.igst
        r["cess"] += li.cess
    return [
        {"hsn": h, "rate": rt, **v, "tax": v["cgst"] + v["sgst"] + v["igst"]}
        for (h, rt), v in rows.items()
    ]


def environment() -> Environment:
    env = Environment(
        loader=FileSystemLoader(TEMPLATES_DIR),
        undefined=StrictUndefined,
        autoescape=True,
        trim_blocks=True,
        lstrip_blocks=True,
    )
    env.filters.update(inr=inr, num=num, pct=pct, d=fmt_date, pos=pos)
    env.globals.update(qr_uri=qr_data_uri, fonts_dir=ensure_fonts().as_uri())
    return env


def html_for(doc: Doc, env: Environment) -> str:
    inv = doc.invoice
    tax = inv.total_cgst + inv.total_sgst + inv.total_igst
    return env.get_template(f"{doc.template}.html.j2").render(
        inv=inv,
        s=doc.supplier_x,
        b=doc.buyer_x,
        x=doc.extras,
        intra=doc.extras["intra"],
        qr=doc.qr_token,
        upi=doc.upi_uri,
        hsn_rows=hsn_summary(inv.line_items),
        total_tax=tax,
        total_qty=sum((li.quantity or Decimal(0) for li in inv.line_items), Decimal(0)),
        seed=doc.seed,
    )


def render(
    doc: Doc, env: Environment, browser: Browser, out: Path, dpi: int = 300
) -> tuple[Path, list[Path]]:
    """Write <id>.html, <id>.pdf and <id>_p<n>.jpg into `out`; return the PDF and page paths.

    300 dpi matches office scanners and phone photos; anything coarser makes dense e-invoice QR
    codes (about 100 modules) unreadable.
    """
    out.mkdir(parents=True, exist_ok=True)
    html_path = out / f"{doc.id}.html"
    html_path.write_text(html_for(doc, env), encoding="utf-8")
    page = browser.new_page()
    try:
        page.goto(html_path.as_uri(), wait_until="load")
        page.evaluate("document.fonts.ready")
        pdf_path = out / f"{doc.id}.pdf"
        page.pdf(path=str(pdf_path), prefer_css_page_size=True, print_background=True)
    finally:
        page.close()
    pages = []
    pdf = pdfium.PdfDocument(str(pdf_path))
    try:
        for i, p in enumerate(pdf):
            jpg = out / f"{doc.id}_p{i + 1}.jpg"
            p.render(scale=dpi / 72).to_pil().convert("RGB").save(jpg, quality=92)
            pages.append(jpg)
    finally:
        pdf.close()
    return pdf_path, pages
