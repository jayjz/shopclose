"""Conservative, evidence-bound refrigerant comparison for human review."""

import re
from decimal import Decimal

_GRADE = re.compile(r"(?<!\w)r[ -]?(?:410a|454b)(?!\w)", re.IGNORECASE)
_POUNDS = re.compile(
    r"(?<![\w.,/+\-−])(\d{1,6}(?:\.\d{1,6})?|\.\d{1,6})\s*"
    r"(?:lbs?|pounds?)\b", re.IGNORECASE,
)
_UNCERTAIN = re.compile(
    r"\b(?:credit|refund|recovered|returned|estimated|approximately|about|"
    r"pack|cylinder|included|bundle|up to|no charge|not charged)\b|[~±≈%]|\s[−-]\s|"
    r"\d\s*(?:oz|ounces?|kg|kgs|grams?|g)\b",
    re.IGNORECASE,
)


def _explicit_pair(text: str) -> tuple[str, Decimal] | None:
    if _UNCERTAIN.search(text):
        return None
    grades = list(_GRADE.finditer(text))
    weights = list(_POUNDS.finditer(text))
    if len(grades) != 1 or len(weights) != 1:
        return None
    grade, weight = grades[0], weights[0]
    if grade.start() < weight.start():
        gap = text[grade.end():weight.start()]
    else:
        gap = text[weight.end():grade.start()]
    if gap.strip().lower() not in {"", "of", ":", "refrigerant"}:
        return None
    quantity = Decimal(weight.group(1))
    if quantity <= 0:
        return None
    return grade.group().upper().replace(" ", "").replace("-", ""), quantity


def compare_refrigerant(
    notes: list[str], invoice_lines: list[tuple[int, str]]
) -> tuple[list[dict], list[dict]]:
    """Return numerical mismatches separately from evidence needing verification."""
    if not notes or not invoice_lines:
        return [], []

    def uncertain(reason: str) -> tuple[list[dict], list[dict]]:
        return [], [{
            "item": "refrigerant",
            "reason": reason,
            "invoice_line_numbers": [n for n, _ in invoice_lines],
        }]

    if len(notes) != 1 or len(invoice_lines) != 1:
        return uncertain("multiple_refrigerant_entries")
    (line_number, line), = invoice_lines
    observed, billed = _explicit_pair(notes[0]), _explicit_pair(line)
    if observed is None or billed is None:
        return uncertain("missing_or_ambiguous_grade_or_weight")
    if observed[0] != billed[0]:
        return uncertain("refrigerant_grade_mismatch")
    if observed[1] == billed[1]:
        return [], []
    return [{
        "item": "refrigerant",
        "grade": observed[0],
        "observed_lb": format(observed[1].normalize(), "f"),
        "invoiced_lb": format(billed[1].normalize(), "f"),
        "invoice_line_number": line_number,
    }], []
