"""Template registry: which split each template belongs to and what documents it can render.

`seen` templates feed train/val; `unseen` templates are held out entirely for the
generalisation test, so the model never sees their layouts during training.
"""

from invoice_data import Constraints

SEEN: dict[str, Constraints] = {
    "s01_tally_grid": Constraints(lines=(1, 14)),
    "s02_modern_minimal": Constraints(lines=(1, 10), services=0.35),
    "s03_corporate_band": Constraints(lines=(1, 12)),
    "s04_einvoice_print": Constraints(lines=(1, 10), force_qr=True),
    "s05_dot_matrix": Constraints(lines=(1, 16), discounts=0.3),
    "s06_bilingual_hindi": Constraints(lines=(1, 10)),
    "s07_services_letterhead": Constraints(lines=(1, 5), services=0.9, qr=0.2),
    "s08_landscape_wide": Constraints(lines=(1, 10), discounts=0.4),
    "s09_pharma_distributor": Constraints(lines=(2, 18), services=0.0, discounts=0.35),
    "s10_thermal_receipt": Constraints(lines=(1, 6), b2c=0.5, qr=0.15),
    "s11_multipage_ledger": Constraints(lines=(18, 48)),
    "s12_formal_serif_stamp": Constraints(lines=(1, 10)),
    "s13_tax_breakup": Constraints(lines=(1, 8), services=0.3),
    "s14_delivery_challan": Constraints(lines=(1, 10), services=0.0),
    "s15_textile_wholesale": Constraints(lines=(1, 10), services=0.0, discounts=0.4),
    "s16_meta_box_right": Constraints(lines=(1, 10), services=0.3),
    "s17_rounded_cards": Constraints(lines=(1, 9)),
    "s18_two_column_boxed": Constraints(lines=(1, 10)),
    "s19_shop_bill_book": Constraints(lines=(1, 6), b2c=0.3, qr=0.1),
    "s20_showroom_retail": Constraints(lines=(1, 6), services=0.0, b2c=0.3),
}
UNSEEN: dict[str, Constraints] = {
    "u01_dark_banner": Constraints(lines=(1, 10), services=0.3),
    "u02_sidebar_split": Constraints(lines=(1, 12)),
    "u03_handwritten_billbook": Constraints(lines=(1, 8), b2c=0.2, qr=0.1),
    "u04_dense_distributor": Constraints(lines=(3, 24), services=0.0, discounts=0.4),
    "u05_qr_footer_gov": Constraints(lines=(1, 10), qr=0.6),
}
ALL = {**SEEN, **UNSEEN}
