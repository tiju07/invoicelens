"""Scoring: field F1 / exact match, line-item F1 via Hungarian matching, document exact match.

All comparisons happen after normalisation (dates ISO, amounts to 2 dp, GSTIN/IRN case, place of
supply by state code, text by case/whitespace/punctuation) so formatting never counts as an error.
"""

import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

import numpy as np
from app.validators.state_codes import state_code_from_text
from rapidfuzz import fuzz
from scipy.optimize import linear_sum_assignment

HEADER_FIELDS = (
    "supplier.name", "supplier.gstin", "supplier.address", "supplier.state_code",
    "buyer.name", "buyer.gstin", "buyer.address", "buyer.state_code",
    "invoice_number", "invoice_date", "place_of_supply", "reverse_charge", "irn",
    "total_taxable", "total_cgst", "total_sgst", "total_igst", "total_cess", "round_off",
    "grand_total", "amount_in_words",
)  # fmt: skip
LINE_FIELDS = (
    "description", "hsn_sac", "quantity", "unit", "rate", "discount", "taxable_value",
    "gst_rate", "cgst", "sgst", "igst", "cess",
)  # fmt: skip
CRITICAL = (
    "supplier.gstin", "buyer.gstin", "invoice_number", "invoice_date", "total_taxable",
    "total_cgst", "total_sgst", "total_igst", "grand_total",
)  # fmt: skip
_AMOUNTS = {
    "total_taxable", "total_cgst", "total_sgst", "total_igst", "total_cess", "round_off",
    "grand_total", "quantity", "rate", "discount", "taxable_value", "gst_rate", "cgst", "sgst",
    "igst", "cess",
}  # fmt: skip
_ZERO_IS_NULL = {"total_cess", "round_off", "discount", "cgst", "sgst", "igst", "cess"}
_TEXT = {"name", "address", "description", "amount_in_words", "unit"}


def _get(d: dict[str, Any] | None, path: str) -> Any:
    node: Any = d
    for part in path.split("."):
        if not isinstance(node, dict):
            return None
        node = node.get(part)
    return node


def normalize(path: str, value: Any) -> Any:
    leaf = path.rsplit(".", 1)[-1]
    if value is None or value == "":
        return None
    if leaf in _AMOUNTS:
        try:
            amount = Decimal(str(value)).quantize(Decimal("0.01"))
        except InvalidOperation:
            return str(value)
        # "no discount" and "discount 0.00" mean the same thing to an accountant.
        return None if amount == 0 and leaf in _ZERO_IS_NULL else amount
    if leaf == "invoice_date":
        try:
            return date.fromisoformat(str(value)).isoformat()
        except ValueError:
            return str(value)
    if leaf in {"gstin", "invoice_number", "hsn_sac"}:
        return re.sub(r"\s+", "", str(value)).upper()
    if leaf == "irn":
        return str(value).strip().lower()
    if leaf == "place_of_supply":
        return state_code_from_text(str(value)) or str(value).strip().lower()
    if leaf == "state_code":
        return str(value).zfill(2)
    if leaf in _TEXT:
        return re.sub(r"[^\w]+", " ", str(value).casefold()).strip()
    return value


@dataclass
class FieldCounts:
    tp: int = 0
    fp: int = 0
    fn: int = 0
    correct: int = 0  # includes null == null
    total: int = 0

    def add(self, gold: Any, pred: Any) -> None:
        self.total += 1
        if gold == pred:
            self.correct += 1
            if gold is not None:
                self.tp += 1
            return
        if pred is not None:
            self.fp += 1
        if gold is not None:
            self.fn += 1

    @property
    def f1(self) -> float:
        denom = 2 * self.tp + self.fp + self.fn
        return 1.0 if denom == 0 else 2 * self.tp / denom

    @property
    def accuracy(self) -> float:
        return self.correct / self.total if self.total else 1.0


@dataclass
class DocScore:
    fields: dict[str, tuple[Any, Any]] = field(default_factory=dict)
    lines: dict[str, list[tuple[Any, Any]]] = field(default_factory=dict)
    critical_ok: bool = False
    unmatched_gold_lines: int = 0
    unmatched_pred_lines: int = 0


def _line_cost(gold: dict[str, Any], pred: dict[str, Any]) -> float:
    sim = (
        fuzz.token_set_ratio(
            normalize("description", gold.get("description")) or "",
            normalize("description", pred.get("description")) or "",
        )
        / 100
    )
    same_amount: bool = normalize("taxable_value", gold.get("taxable_value")) == normalize(
        "taxable_value", pred.get("taxable_value")
    )
    return float(1 - (0.5 * sim + 0.5 * same_amount))


def score_document(gold: dict[str, Any], pred: dict[str, Any] | None) -> DocScore:
    s = DocScore()
    pred = pred or {}
    for f in HEADER_FIELDS:
        s.fields[f] = (normalize(f, _get(gold, f)), normalize(f, _get(pred, f)))
    s.critical_ok = all(s.fields[f][0] == s.fields[f][1] for f in CRITICAL)

    g_lines: list[dict[str, Any]] = gold.get("line_items") or []
    p_lines: list[dict[str, Any]] = pred.get("line_items") or []
    s.lines = {f: [] for f in LINE_FIELDS}
    matched_g, matched_p = set(), set()
    if g_lines and p_lines:
        cost = np.array([[_line_cost(g, p) for p in p_lines] for g in g_lines])
        rows, cols = linear_sum_assignment(cost)
        for r, c in zip(rows, cols, strict=True):
            if cost[r, c] > 0.75:  # neither the text nor the amount agrees: not the same row
                continue
            matched_g.add(r)
            matched_p.add(c)
            for f in LINE_FIELDS:
                s.lines[f].append(
                    (normalize(f, g_lines[r].get(f)), normalize(f, p_lines[c].get(f)))
                )
    for r, g in enumerate(g_lines):
        if r not in matched_g:
            for f in LINE_FIELDS:
                s.lines[f].append((normalize(f, g.get(f)), None))
    for c, p in enumerate(p_lines):
        if c not in matched_p:
            for f in LINE_FIELDS:
                s.lines[f].append((None, normalize(f, p.get(f))))
    s.unmatched_gold_lines = len(g_lines) - len(matched_g)
    s.unmatched_pred_lines = len(p_lines) - len(matched_p)
    return s


@dataclass
class Aggregate:
    n: int = 0
    fields: dict[str, FieldCounts] = field(default_factory=dict)
    lines: dict[str, FieldCounts] = field(default_factory=dict)
    doc_exact: int = 0
    first_pass_valid: int = 0
    final_valid: int = 0
    repaired: int = 0
    costs: list[float] = field(default_factory=list)
    latencies: list[int] = field(default_factory=list)
    errors_by_field: Counter[str] = field(default_factory=Counter)

    def add(self, s: DocScore, rec: dict[str, Any]) -> None:
        self.n += 1
        for f, (g, p) in s.fields.items():
            self.fields.setdefault(f, FieldCounts()).add(g, p)
            if g != p:
                self.errors_by_field[f] += 1
        for f, pairs in s.lines.items():
            counts = self.lines.setdefault(f, FieldCounts())
            for g, p in pairs:
                counts.add(g, p)
        self.doc_exact += s.critical_ok
        self.first_pass_valid += bool(rec.get("first_pass_valid"))
        self.final_valid += bool(rec.get("final_valid"))
        self.repaired += bool(rec.get("repaired"))
        if rec.get("cost_usd") is not None:
            self.costs.append(float(rec["cost_usd"]))
        if rec.get("latency_ms") is not None:
            self.latencies.append(int(rec["latency_ms"]))

    def summary(self) -> dict[str, Any]:
        def micro(counts: dict[str, FieldCounts]) -> float:
            tp = sum(c.tp for c in counts.values())
            fp = sum(c.fp for c in counts.values())
            fn = sum(c.fn for c in counts.values())
            return 1.0 if not (tp + fp + fn) else 2 * tp / (2 * tp + fp + fn)

        lat = np.array(self.latencies) if self.latencies else None
        return {
            "n": self.n,
            "field_f1": round(micro(self.fields), 4),
            "line_item_f1": round(micro(self.lines), 4),
            "doc_exact_match": round(self.doc_exact / self.n, 4) if self.n else None,
            "first_pass_valid": round(self.first_pass_valid / self.n, 4) if self.n else None,
            "final_valid": round(self.final_valid / self.n, 4) if self.n else None,
            "repair_rate": round(self.repaired / self.n, 4) if self.n else None,
            "cost_per_1k_usd": round(1000 * sum(self.costs) / len(self.costs), 2)
            if self.costs
            else None,
            "latency_p50_ms": int(np.percentile(lat, 50)) if lat is not None else None,
            "latency_p95_ms": int(np.percentile(lat, 95)) if lat is not None else None,
            "per_field_f1": {f: round(c.f1, 4) for f, c in sorted(self.fields.items())},
            "per_line_field_f1": {f: round(c.f1, 4) for f, c in sorted(self.lines.items())},
        }
