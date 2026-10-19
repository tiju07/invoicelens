from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import pytest
import segno
from hypothesis import given
from hypothesis import strategies as st
from PIL import Image

from app.pipeline.validate import validate
from app.schemas.gst_invoice import GSTInvoice
from app.schemas.invoice_math import make_line, totals
from app.validators import dates, einvoice_qr, gstin, hsn, state_codes, tax_logic
from app.validators.checks import Check
from tests.factories import KA_GSTIN, invoice

TODAY = date(2026, 10, 20)

# GSTINs that companies publish on their own websites (all retrieved 2026-10-20):
PUBLISHED_GSTINS = [
    # DSP Asset Managers, state-wise list: https://www.dspim.com/gst
    "27AAICD5570D2ZN", "27AAICD5570D1ZO", "37AAICD5570D1ZN", "18AAICD5570D1ZN",
    "10AAICD5570D1Z3", "04AAICD5570D1ZW", "22AAICD5570D1ZY", "07AAICD5570D1ZQ",
    "30AAICD5570D1Z1", "24AAICD5570D1ZU", "06AAICD5570D1ZS", "20AAICD5570D1Z2",
    "29AAICD5570D1ZK", "32AAICD5570D1ZX", "23AAICD5570D1ZW", "21AAICD5570D1Z0",
    "03AAICD5570D1ZY", "08AAICD5570D1ZO", "33AAICD5570D1ZV", "36AAICD5570D1ZP",
    "05AAICD5570D1ZU", "09AAICD5570D1ZM", "19AAICD5570D1ZL",
    # MathWorks India: https://au.mathworks.com/company/trust-center/taxid/india.html
    "29AAFCM4071R1ZR",
    # Elementar India: https://www.elementar.com/in/imprint.html
    "06AAECE2593D2ZT",
]  # fmt: skip

NIC_SAMPLE_QR = (
    (Path(__file__).parent / "fixtures" / "nic_sample_signed_qr.jwt").read_text().strip()
)


def failing(report_checks: list[Check], code: str) -> list[Check]:
    return [c for c in report_checks if c.code == code and not c.ok]


# ---------- GSTIN ----------


@pytest.mark.parametrize("g", PUBLISHED_GSTINS)
def test_published_gstins_pass(g: str) -> None:
    assert gstin.is_valid(g)
    assert all(c.ok for c in gstin.check(g, "supplier.gstin"))


_pan = st.tuples(
    st.text("ABCDEFGHIJKLMNOPQRSTUVWXYZ", min_size=5, max_size=5),
    st.text("0123456789", min_size=4, max_size=4),
    st.text("ABCDEFGHIJKLMNOPQRSTUVWXYZ", min_size=1, max_size=1),
).map("".join)
_first14 = st.builds(
    lambda sc, pan, ent: f"{sc}{pan}{ent}Z",
    st.sampled_from(sorted(state_codes.GSTIN_STATE_CODES)),
    _pan,
    st.sampled_from("123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"),
)


@given(_first14)
def test_generated_gstins_validate(first14: str) -> None:
    assert gstin.is_valid(first14 + gstin.check_char(first14))


@given(_first14, st.integers(0, 13), st.sampled_from(gstin.CHARSET))
def test_any_single_substitution_changes_check_char(first14: str, pos: int, ch: str) -> None:
    mutated = first14[:pos] + ch + first14[pos + 1 :]
    if mutated != first14:
        assert gstin.check_char(mutated) != gstin.check_char(first14)


def test_gstin_error_messages() -> None:
    bad_check = KA_GSTIN[:14] + ("A" if KA_GSTIN[14] != "A" else "B")
    assert failing(gstin.check(bad_check, "f"), "gstin.checksum")
    assert failing(gstin.check("29AAICD5570D1Z", "f"), "gstin.format")
    fake_state = "28" + KA_GSTIN[2:14]
    assert failing(gstin.check(fake_state + gstin.check_char(fake_state), "f"), "gstin.state_code")
    assert gstin.check(None, "f") == []


# ---------- State codes ----------


@pytest.mark.parametrize(
    ("text", "code"),
    [
        ("29", "29"),
        ("29-Karnataka", "29"),
        ("Karnataka (29)", "29"),
        ("karnataka", "29"),
        ("Orissa", "21"),
        ("Jammu & Kashmir", "01"),
        ("Tamil Nadu", "33"),
        ("28", None),
        ("Atlantis", None),
        (None, None),
    ],
)
def test_state_code_from_text(text: str | None, code: str | None) -> None:
    assert state_codes.state_code_from_text(text) == code


# ---------- Tax logic & arithmetic ----------


@pytest.mark.parametrize("intra", [True, False])
def test_consistent_invoice_passes(intra: bool) -> None:
    report = validate(invoice(intra), today=TODAY)
    assert report.ok, report.errors
    assert not [c for c in report.checks if not c.ok]


def test_igst_on_intra_state_is_flagged() -> None:
    inter_lines = invoice(intra=False).line_items
    inv = invoice(intra=True, line_items=inter_lines, **totals(inter_lines))
    assert failing(tax_logic.check(inv), "tax.intra_igst")


def test_cgst_on_inter_state_is_flagged() -> None:
    intra_lines = invoice(intra=True).line_items
    inv = invoice(intra=False, line_items=intra_lines, **totals(intra_lines))
    assert failing(tax_logic.check(inv), "tax.inter_cgst")


def test_cgst_ne_sgst_is_flagged() -> None:
    inv = invoice(intra=True)
    bad = inv.model_copy(update={"total_sgst": inv.total_sgst + 50})
    assert failing(tax_logic.check(bad), "tax.cgst_ne_sgst")


@pytest.mark.parametrize(
    ("update", "code"),
    [
        ({"reverse_charge": True}, "tax.reverse_charge"),
        ({"place_of_supply": "96-Other Countries"}, "tax.export"),
    ],
)
def test_special_cases_are_warnings_not_errors(update: dict[str, str | bool], code: str) -> None:
    report = validate(invoice(intra=False, **update), today=TODAY)
    flagged = failing(report.checks, code)
    assert flagged
    assert flagged[0].severity == "warning"
    assert report.ok


def test_arithmetic_errors_point_at_the_field() -> None:
    inv = invoice()
    li = inv.line_items[0].model_copy(update={"taxable_value": Decimal("24000")})
    bad = inv.model_copy(update={"line_items": [li, inv.line_items[1]]})
    fields = {c.field for c in validate(bad, today=TODAY).errors}
    assert {"line_items.0.taxable_value", "line_items.0.cgst", "total_taxable"} <= fields


money_st = st.decimals(min_value=Decimal("0.5"), max_value=Decimal("99999"), places=2)
line_st = st.builds(
    lambda q, r, g, d, intra: (q, r, g, d, intra),
    st.integers(1, 500).map(Decimal),
    money_st,
    st.sampled_from([Decimal(x) for x in (0, 5, 12, 18, 28, 40)]),
    st.decimals(min_value=0, max_value=50, places=2),
    st.booleans(),
)


@given(st.lists(line_st, min_size=1, max_size=30), st.booleans())
def test_any_consistent_invoice_passes_arithmetic(
    raw: list[tuple[Decimal, Decimal, Decimal, Decimal, bool]], intra: bool
) -> None:
    items = [
        make_line(
            description=f"Item {i}",
            hsn_sac="8471",
            quantity=q,
            unit="NOS",
            rate=r,
            gst_rate=g,
            intra_state=intra,
            discount=min(d, q * r),
        )
        for i, (q, r, g, d, _) in enumerate(raw)
    ]
    inv = invoice(intra=intra, line_items=items, **totals(items))
    report = validate(inv, today=TODAY)
    assert not [c for c in report.errors if c.code.startswith("arith")], report.errors


@given(st.decimals(min_value=Decimal("1.01"), max_value=Decimal(100000), places=2), st.booleans())
def test_grand_total_off_by_more_than_a_rupee_fails(delta: Decimal, sign: bool) -> None:
    inv = invoice()
    bad = inv.model_copy(update={"grand_total": inv.grand_total + (delta if sign else -delta)})
    assert failing(validate(bad, today=TODAY).checks, "arith.grand_total")


# ---------- HSN & dates ----------


@pytest.mark.parametrize(
    ("code", "ok"),
    [("8471", True), ("847130", True), ("84713010", True), ("998314", True), ("84713", False),
     ("8471A0", False), ("", False)],
)  # fmt: skip
def test_hsn(code: str, ok: bool) -> None:
    assert hsn.check(code, "f")[0].ok is ok


def test_dates() -> None:
    assert dates.check(date(2017, 7, 1), TODAY)[0].ok
    assert not dates.check(date(2017, 6, 30), TODAY)[0].ok
    assert not dates.check(date(2026, 10, 21), TODAY)[0].ok


# ---------- e-invoice QR ----------


def test_decodes_nic_sample_signed_qr() -> None:
    # Sample SignedQRCode from https://einv-apisandbox.nic.in/version1.03/generate-irn.html
    qr = einvoice_qr.decode(NIC_SAMPLE_QR)
    assert qr is not None
    assert qr.seller_gstin == "37ARZPT4384Q1MT"
    assert qr.buyer_gstin == "11AAACT3904F1ZZ"
    assert qr.doc_no == "DD-20200804-9"
    assert qr.doc_date == date(2020, 8, 4)
    assert qr.total_value == Decimal("7776.3")
    assert qr.item_count == 3
    assert qr.irn == "11f8ef701fe294d4a14aad0b12457e62775d0fdc41a0acf05b74fbb2ddc47acb"


@pytest.mark.parametrize("junk", ["", "not-a-jwt", "a.b.c", "https://example.com/upi?pa=x"])
def test_non_einvoice_qr_is_ignored(junk: str) -> None:
    assert einvoice_qr.decode(junk) is None


def _payload_for(inv: GSTInvoice, irn: str) -> einvoice_qr.QrPayload:
    return einvoice_qr.QrPayload(
        seller_gstin=inv.supplier.gstin or "",
        buyer_gstin=inv.buyer.gstin,
        doc_no=inv.invoice_number,
        doc_type="INV",
        doc_date=inv.invoice_date,
        total_value=inv.grand_total,
        item_count=len(inv.line_items),
        main_hsn="94032010",
        irn=irn,
        irn_date=datetime(2025, 6, 14, 11, 5),
    )


def test_qr_cross_check() -> None:
    irn = "a" * 64
    inv = invoice(irn=irn)
    qr = _payload_for(inv, irn)
    assert all(c.ok for c in einvoice_qr.check(inv, qr))

    tampered = qr.model_copy(update={"doc_no": "INV/2025-26/0043", "total_value": Decimal(1)})
    codes = {c.code for c in einvoice_qr.check(inv, tampered) if not c.ok}
    assert codes == {"qr.doc_no", "qr.total"}

    early = qr.model_copy(update={"irn_date": datetime(2025, 6, 1)})
    assert failing(einvoice_qr.check(inv, early), "qr.irn_date")


def test_finds_signed_qr_in_page_image(tmp_path: Path) -> None:
    path = tmp_path / "qr.png"
    segno.make(NIC_SAMPLE_QR, error="m").save(str(path), scale=4, border=4)
    page = Image.new("RGB", (1240, 1754), "white")
    page.paste(Image.open(path).convert("RGB"), (700, 80))
    found = einvoice_qr.find_in_images([page])
    assert found is not None
    assert found.doc_no == "DD-20200804-9"


def test_irn_format() -> None:
    assert einvoice_qr.check_irn_format("ab" * 32)[0].ok
    assert not einvoice_qr.check_irn_format("xyz")[0].ok
