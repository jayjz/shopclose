import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def load_fixture(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8-sig"))


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_missing_refrigerant():
    response = client.post(
        "/review",
        json=load_fixture("job_missing_charge.json"),
    )
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "review_needed"
    assert result["possible_omissions"] == ["refrigerant"]
    assert result["requires_human_approval"] is True


def test_clean_invoice():
    response = client.post(
        "/review",
        json=load_fixture("job_clean.json"),
    )
    assert response.status_code == 200
    assert response.json()["possible_omissions"] == []


def test_invalid_request():
    response = client.post("/review", json={"job_id": "123"})
    assert response.status_code == 422


@pytest.mark.parametrize(
    ("notes", "expected"),
    [
        ("Never installed capacitor.", []),
        ("Didn't replace contactor", []),
        ("Did not replace capacitor and contactor", []),
        ("Did not replace capacitor but installed contactor.", ["contactor"]),
        ("Replaced capacitor and never installed contactor.", ["capacitor"]),
        ("Tested capacitor, recommended replacing contactor.", []),
        ("Found refrigerant low; quoted recharge", []),
        ("Recovered 2 lb R-410A", []),
        ("Installed capacitor under warranty.", ["capacitor"]),
        ("Replaced contactor. Did not replace capacitor.", ["contactor"]),
        ("Replaced capacitor but not contactor.", ["capacitor"]),
        ("Replaced capacitor after testing contactor.", ["capacitor"]),
        ("Replaced capacitor, contactor tested good.", ["capacitor"]),
        ("Replaced blower motor and capacitor tested good.", []),
        ("Added sealant and 2.5 lb R-410A was recovered.", []),
        ("Did not install capacitor. Replaced capacitor later.", ["capacitor"]),
        ("Replaced capacitor and added 2.5 lb R-410A.", ["capacitor", "refrigerant"]),
    ],
)
def test_completed_work_is_distinct_from_mentions(notes, expected):
    response = client.post(
        "/review", json={"job_id": "synthetic", "technician_notes": notes, "invoice_items": []}
    )
    assert response.status_code == 200
    result = response.json()
    assert result["possible_omissions"] == expected
    assert result["status"] == ("review_needed" if expected else "no_rule_flags")
    assert result["requires_human_approval"] is True


@pytest.mark.parametrize(
    ("notes", "invoice", "kind", "reason"),
    [
        ("Added 3 lb R-410A.", ["R410A .5 lb"], "mismatch", None),
        ("Added 0.50 lb R410A.", ["R-410A 0.5 lb"], "clear", None),
        ("Added 1 lb R454B.", ["R-454B 2 lb"], "mismatch", None),
        ("Added 3 lb R410A.", ["R-410A recharge"], "verify", "missing_or_ambiguous_grade_or_weight"),
        ("Added 3 lb R410A.", ["3 lb R454B"], "verify", "refrigerant_grade_mismatch"),
        ("Added 3 lb R410A.", ["R410A 3 kg"], "verify", "missing_or_ambiguous_grade_or_weight"),
        ("Added 1/2 lb R410A.", ["R410A 2 lb"], "verify", "missing_or_ambiguous_grade_or_weight"),
        ("Added 3 lb R410A.", ["R410A 3 lb 8 oz"], "verify", "missing_or_ambiguous_grade_or_weight"),
        ("Added 3 lb R410A.", ["R410A credit 3 lb"], "verify", "missing_or_ambiguous_grade_or_weight"),
        ("Added 3 lb R410A.", ["R410A 1 lb", "R410A 2 lb"], "verify", "multiple_refrigerant_entries"),
        ("Added 3 lb R410A. Added 3 lb R410A.", ["R410A 3 lb"], "verify", "multiple_refrigerant_entries"),
        ("Added about 3 lb R410A.", ["R410A 3 lb"], "verify", "missing_or_ambiguous_grade_or_weight"),
        ("Added 3 lb refrigerant.", ["3 lb R410A"], "verify", "missing_or_ambiguous_grade_or_weight"),
        ("Added 3 lb R410A.", ["R410A service, labor 3 lb"], "verify", "missing_or_ambiguous_grade_or_weight"),
        ("Never added 3 lb R410A.", ["R410A 3 lb"], "clear", None),
        ("Recovered 2.5 lb R410A, then added .5 lb R410A.", ["R410A 0.50 lb"], "clear", None),
        ("Added R410A −3 lb.", ["R410A 3 lb"], "verify", "missing_or_ambiguous_grade_or_weight"),
    ],
)
def test_refrigerant_amounts_only_compare_supported_evidence(notes, invoice, kind, reason):
    response = client.post(
        "/review",
        json={"job_id": "synthetic", "technician_notes": notes, "invoice_items": ["Diagnostic"] + invoice},
    )
    assert response.status_code == 200
    result = response.json()
    assert not result["possible_omissions"]
    assert result["requires_human_approval"] is True
    assert result["status"] == ("no_rule_flags" if kind == "clear" else "review_needed")
    if kind == "mismatch":
        assert not result["needs_verification"]
        [delta] = result["quantity_discrepancies"]
        assert delta["invoice_line_number"] == 2
        assert float(delta["observed_lb"]) != float(delta["invoiced_lb"])
        if delta["grade"] == "R410A":
            assert delta["observed_lb"] == "3"
            assert delta["invoiced_lb"] == "0.5"
    elif kind == "verify":
        assert not result["quantity_discrepancies"]
        [gap] = result["needs_verification"]
        assert gap["reason"] == reason
        assert gap["invoice_line_numbers"][0] == 2
    else:
        assert not result["quantity_discrepancies"]
        assert not result["needs_verification"]
