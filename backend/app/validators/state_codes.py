"""GST state codes, verbatim from the NIC e-invoice State master.

Source: https://einvoice1.gst.gov.in/Others/MasterCodes (State master), retrieved 2026-10-20.
Code 28 (undivided Andhra Pradesh) is absent from the master; Andhra Pradesh registers under 37.
"""

import re

SOURCE_URL = "https://einvoice1.gst.gov.in/Others/MasterCodes"
RETRIEVED = "2026-10-20"

STATE_CODES: dict[str, str] = {
    "01": "JAMMU AND KASHMIR",
    "02": "HIMACHAL PRADESH",
    "03": "PUNJAB",
    "04": "CHANDIGARH",
    "05": "UTTARAKHAND",
    "06": "HARYANA",
    "07": "DELHI",
    "08": "RAJASTHAN",
    "09": "UTTAR PRADESH",
    "10": "BIHAR",
    "11": "SIKKIM",
    "12": "ARUNACHAL PRADESH",
    "13": "NAGALAND",
    "14": "MANIPUR",
    "15": "MIZORAM",
    "16": "TRIPURA",
    "17": "MEGHALAYA",
    "18": "ASSAM",
    "19": "WEST BENGAL",
    "20": "JHARKHAND",
    "21": "ODISHA",
    "22": "CHHATTISGARH",
    "23": "MADHYA PRADESH",
    "24": "GUJARAT",
    "25": "DAMAN AND DIU",
    "26": "DADRA AND NAGAR HAVELI",
    "27": "MAHARASHTRA",
    "29": "KARNATAKA",
    "30": "GOA",
    "31": "LAKSHADWEEP",
    "32": "KERALA",
    "33": "TAMIL NADU",
    "34": "PUDUCHERRY",
    "35": "ANDAMAN AND NICOBAR",
    "36": "TELANGANA",
    "37": "ANDHRA PRADESH",
    "38": "LADAKH",
    "96": "OTHER COUNTRIES",
    "97": "Other Territory",
    "99": "OTHER COUNTRIES",  # the master labels 99 this way; GST uses 99 for Centre Jurisdiction
}

# 96 is a place-of-supply code for exports; no GSTIN is issued under it.
GSTIN_STATE_CODES = frozenset(STATE_CODES) - {"96"}
EXPORT_CODES = frozenset({"96"})

# Spellings seen on real invoices that differ from the master's names.
_ALIASES = {
    "ORISSA": "21",
    "PONDICHERRY": "34",
    "ANDAMAN AND NICOBAR ISLANDS": "35",
    "DADRA AND NAGAR HAVELI AND DAMAN AND DIU": "26",
    "NCT OF DELHI": "07",
    "NEW DELHI": "07",
    "JAMMU & KASHMIR": "01",
}
_BY_NAME = {name.upper(): code for code, name in STATE_CODES.items() if code not in {"96", "99"}}
_BY_NAME.update(_ALIASES)


def state_code_from_text(text: str | None) -> str | None:
    """Resolve "29", "29-Karnataka", "Karnataka (29)" or "Karnataka" to a 2-digit code."""
    if not text:
        return None
    if m := re.search(r"(?<!\d)(\d{1,2})(?!\d)", text):
        code = m.group(1).zfill(2)
        return code if code in STATE_CODES else None
    name = re.sub(r"\s+", " ", text.replace("&", "AND")).strip(" .,-").upper()
    return _BY_NAME.get(name) or _BY_NAME.get(name.replace("AND", "&"))
