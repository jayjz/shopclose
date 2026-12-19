"""Run four invented ShopClose checks offline: python -m app.demo_closeout."""

import json
from dataclasses import dataclass

from app.gatekeeper import Job, review_job


@dataclass(frozen=True)
class Case:
    id: str
    notes: str
    quote: str
    invoice: tuple[str, ...]
    status: str
    findings: tuple[tuple, tuple, tuple]
    evidence_lines: tuple[int, ...]


CASES = (
    Case(
        "consistent", "Replaced failed capacitor. No further work.", "Replaced failed capacitor",
        ("Diagnostic", "Capacitor replacement"), "no_rule_flags", ((), (), ()), (2,),
    ),
    Case(
        "weight-mismatch", "Added 3 lb R-410A. Retested cooling.", "Added 3 lb R-410A",
        ("Diagnostic", "R410A 0.5 lb"), "review_needed", ((), (("R410A", "3", "0.5"),), ()), (2,),
    ),
    Case(
        "missing-weight", "Added 3 lb R-410A.", "Added 3 lb R-410A",
        ("R-410A recharge + diagnostic",), "review_needed",
        ((), (), ("missing_or_ambiguous_grade_or_weight",)), (1,),
    ),
    Case(
        "credit-reversal", "Added 2 lb R-410A to Unit 1. Unit 2 checked, 0 lb needed.",
        "Added 2 lb R-410A",
        ("R-410A refrigerant - 4 lb", "Warranty credit - R-410A - -2 lb"),
        "review_needed", ((), (), ("multiple_refrigerant_entries",)), (1, 2),
    ),
)


def evaluate(case: Case) -> dict:
    job = Job(job_id=case.id, technician_notes=case.notes, invoice_items=list(case.invoice))
    original = job.model_dump()
    result = review_job(job)
    summary = (
        tuple(result["possible_omissions"]),
        tuple(
            (item["grade"], item["observed_lb"], item["invoiced_lb"])
            for item in result["quantity_discrepancies"]
        ),
        tuple(item["reason"] for item in result["needs_verification"]),
    )
    observed_lines = tuple(sorted({
        *(item["invoice_line_number"] for item in result["quantity_discrepancies"]),
        *(n for item in result["needs_verification"] for n in item["invoice_line_numbers"]),
    }))
    if (
        job.model_dump() != original
        or result["requires_human_approval"] is not True
        or result["status"] != case.status
        or summary != case.findings
        or (case.status == "review_needed" and observed_lines != case.evidence_lines)
    ):
        raise ValueError(f"{case.id}: unexpected outcome or evidence binding")
    start = case.notes.index(case.quote)
    return {
        **result,
        "synthetic": True,
        "source": {
            "note": {"start": start, "end": start + len(case.quote), "quote": case.quote},
            "invoice_lines": [{"line": n, "quote": case.invoice[n - 1]} for n in case.evidence_lines],
        },
    }


def main() -> int:
    output = [evaluate(case) for case in CASES]
    print(json.dumps(output, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
