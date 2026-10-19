from decimal import Decimal
from pathlib import Path

import numpy as np
import pytest
from app.pipeline.validate import validate
from PIL import Image
from playwright.sync_api import sync_playwright

from augment import PROFILES, augment
from generate import _pdf_text, check_printed, template_for
from invoice_data import GENERATED_ON, generate
from render import environment, html_for, inr, render
from templates_registry import ALL, SEEN, UNSEEN


def test_twenty_seen_five_unseen() -> None:
    assert len(SEEN) == 20
    assert len(UNSEEN) == 5
    assert not set(SEEN) & set(UNSEEN)
    templates = {p.name.removesuffix(".html.j2") for p in Path("templates").glob("[su]*.html.j2")}
    assert templates == set(ALL)


@pytest.mark.parametrize("template", sorted(ALL))
def test_every_generated_invoice_passes_every_validator(template: str) -> None:
    for seed in range(150):
        inv = generate(seed, template, ALL[template]).invoice
        failed = [c for c in validate(inv, today=GENERATED_ON).checks if not c.ok]
        assert not failed, (template, seed, failed)


def test_generation_is_deterministic() -> None:
    env = environment()
    for template in ("s01_tally_grid", "u03_handwritten_billbook"):
        a, b = (generate(42, template, ALL[template]) for _ in range(2))
        assert a.label() == b.label()
        assert a.qr_token == b.qr_token
        assert html_for(a, env) == html_for(b, env)
    assert (
        generate(1, "s01_tally_grid", ALL["s01_tally_grid"]).label()
        != generate(2, "s01_tally_grid", ALL["s01_tally_grid"]).label()
    )


def test_splits_use_their_own_templates() -> None:
    assert {template_for("test_unseen", i, 0) for i in range(50)} == set(UNSEEN)
    assert {template_for("train", i, 0) for i in range(40)} == set(SEEN)


def test_einvoice_qr_round_trips_through_validator() -> None:
    from app.validators import einvoice_qr

    doc = generate(3, "s04_einvoice_print", ALL["s04_einvoice_print"])
    assert doc.qr_token is not None
    payload = einvoice_qr.decode(doc.qr_token)
    assert payload is not None
    assert all(c.ok for c in einvoice_qr.check(doc.invoice, payload))


def test_inr_grouping() -> None:
    assert inr(Decimal("1234567.8")) == "12,34,567.80"
    assert inr(Decimal("999")) == "999.00"
    assert inr(Decimal("-1000"), symbol="₹") == "-₹1,000.00"
    assert inr(Decimal("100000"), dp=0) == "1,00,000"


def test_augmentation_is_deterministic_and_keeps_size_for_flat_profiles() -> None:
    img = Image.new("RGB", (400, 560), "white")
    for profile in PROFILES:
        a, b = augment(img, profile, 7), augment(img, profile, 7)
        assert np.array_equal(np.asarray(a), np.asarray(b)), profile
        if profile != "phone":
            assert a.size == img.size


def test_every_template_renders_its_labels(tmp_path: Path) -> None:
    env = environment()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--allow-file-access-from-files"])
        for template in sorted(ALL):
            doc = generate(11, template, ALL[template])
            pdf, pages = render(doc, env, browser, tmp_path)
            assert pages
            check_printed(doc, _pdf_text(pdf))
        browser.close()
