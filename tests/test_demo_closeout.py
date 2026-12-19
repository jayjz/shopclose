import json
import subprocess
import sys

from app.demo_closeout import CASES


def test_offline_demo_reports_exact_source_quotes_and_never_approves():
    run = subprocess.run(
        [sys.executable, "-m", "app.demo_closeout"], check=True,
        capture_output=True, text=True, timeout=10,
    )
    output = json.loads(run.stdout)
    assert len(output) == len(CASES) == 4
    for receipt, case in zip(output, CASES, strict=True):
        assert receipt["job_id"] == case.id
        assert receipt["requires_human_approval"] is True
        assert receipt["status"] == case.status
        note = receipt["source"]["note"]
        assert case.notes[note["start"]:note["end"]] == note["quote"] == case.quote
        assert receipt["source"]["invoice_lines"] == [
            {"line": n, "quote": case.invoice[n - 1]} for n in case.evidence_lines
        ]
    assert output[-1]["quantity_discrepancies"] == []
    assert output[-1]["needs_verification"] == [{
        "item": "refrigerant",
        "reason": "multiple_refrigerant_entries",
        "invoice_line_numbers": [1, 2],
    }]
