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
