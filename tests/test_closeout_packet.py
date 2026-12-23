import pytest
from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def packet(notes, invoice):
    response = client.post("/review-packet", json={
        "job_id": "synthetic", "technician_notes": notes, "invoice_items": invoice,
    })
    assert response.status_code == 200
    data = response.json()
    assert data["requires_human_approval"] is True
    for entry in data["questions"]:
        assert entry["question"].endswith("?")
        assert entry["question"].count("?") == 1
        for key, lines in (("technician_notes", notes.splitlines()), ("invoice_items", invoice)):
            for ref in entry[key]:
                assert lines[ref["line"] - 1] == ref["text"]
    return data


@pytest.mark.parametrize("prefix", ["VOID: ", "Quote only: ", "[CANCELLED] "])
def test_inactive_line_alone_does_not_cover_work(prefix):
    line = prefix + "Capacitor replacement"
    data = packet("Diagnostic.\n\nReplaced failed capacitor.", ["Labor", line])
    [q] = data["questions"]
    assert data["status"] == "review_needed"
    assert q["code"] == "reconcile_completed_work"
    assert q["technician_notes"] == [{"line": 3, "text": "Replaced failed capacitor."}]
    assert q["invoice_items"] == [{"line": 2, "text": line}]
    assert f"Draft line 2: {line}" in data["copy_text"]


def test_active_corrected_row_can_cover_work():
    data = packet("Did not install capacitor at first.\nReplaced capacitor later.",
                  ["Quote only: capacitor replacement", "Capacitor replacement"])
    assert data["status"] == "no_rule_flags"
    assert data["questions"] == []
    assert "does not certify" in data["copy_text"]


def test_diagnostic_in_note_does_not_support_replacement_charge():
    [q] = packet("Tested the contactor. Replaced the capacitor.",
                 ["Contactor replacement", "Capacitor replacement"])["questions"]
    assert (q["item"], q["code"]) == ("contactor", "confirm_billed_work")
    assert q["invoice_items"][0]["line"] == 1


def test_diagnostic_on_draft_does_not_cover_explicit_replacement():
    [q] = packet("Installed a capacitor.", ["Capacitor diagnostic"])["questions"]
    assert q["code"] == "reconcile_completed_work"


def test_diagnostic_only_is_not_treated_as_replacement():
    assert packet("Tested capacitor, readings normal.", ["Capacitor diagnostic"])["questions"] == []


def test_retraction_is_a_question_not_a_billing_decision():
    [q] = packet("Replaced capacitor.\n\nCorrection: capacitor was not replaced.",
                 ["Capacitor replacement"])["questions"]
    assert q["code"] == "clarify_correction"
    assert [ref["line"] for ref in q["technician_notes"]] == [1, 3]


def test_quantity_reconciliation_preserves_original_position_after_filtering():
    [q] = packet("Added 3 lb R-410A.", ["VOID: R410A 3 lb", "R410A 0.5 lb"])["questions"]
    assert q["code"] == "reconcile_quantity"
    assert q["invoice_items"] == [{"line": 2, "text": "R410A 0.5 lb"}]
    assert "3 lb" in q["question"] and "0.5 lb" in q["question"]


def test_no_evidence_is_not_invented():
    [q] = packet("No service note available.", ["Capacitor replacement"])["questions"]
    assert q["technician_notes"] == []
    assert q["invoice_items"][0]["line"] == 1


def test_original_route_still_uses_original_contract():
    result = client.post("/review", json={
        "job_id": "synthetic", "technician_notes": "Replaced capacitor.",
        "invoice_items": ["VOID: capacitor replacement"],
    }).json()
    assert result["status"] == "no_rule_flags"
    assert "questions" not in result


def test_scope_cannot_cross_equipment():
    [q] = packet("Unit A: replaced capacitor.\nUnit B: tested capacitor only.",
                 ["Unit B capacitor replacement"])["questions"]
    assert q["code"] == "confirm_equipment"


def test_duplicate_charge_requires_distinct_work_evidence():
    [q] = packet("Replaced capacitor.", ["Capacitor replacement", "Capacitor replacement"])["questions"]
    assert q["code"] == "confirm_distinct_work"
    assert [ref["line"] for ref in q["invoice_items"]] == [1, 2]


def test_two_distinct_equipment_jobs_are_not_duplicate():
    data = packet("Unit A: replaced capacitor.\nUnit B: replaced capacitor.",
                  ["Unit A capacitor replacement", "Unit B capacitor replacement"])
    assert data["questions"] == []


def test_contradictory_cap_shorthand_is_not_a_clear():
    [q] = packet("Installed capacitor.\nCorrection: only tested the cap.",
                 ["Capacitor replacement"])["questions"]
    assert q["code"] == "clarify_correction"


def test_explicit_recovery_service_not_confused_with_added_material():
    data = packet("Recovered 3 lb R410A; did not add any.", ["R410A recovery service, 3 lb"])
    assert data["questions"] == []


def test_wrong_recovery_amount_requires_reconciliation():
    [q] = packet("Recovered 3 lb R410A.", ["R410A recovery service, 2 lb"])["questions"]
    assert q["code"] == "reconcile_recovery"


def test_recovery_does_not_clear_an_addition_charge():
    [q] = packet("Recovered 3 lb R410A.", ["R410A added 3 lb"])["questions"]
    assert q["code"] == "confirm_billed_work"


def test_unassessed_material_is_visible_and_referred_to_the_office():
    data = packet("Replaced capacitor. Inspected outdoor unit.",
                  ["Capacitor replacement", "Compressor winding kit", "Diagnostic fee"])
    assert data["status"] == "review_needed"
    [q] = data["questions"]
    assert q["code"] == "review_unassessed_material"
    assert q["technician_notes"] == []
    assert q["invoice_items"] == [{"line": 2, "text": "Compressor winding kit"}]
    assert [r["assessment"] for r in data["invoice_coverage"]] == [
        "checked_by_limited_rules", "unassessed", "outside_material_rules",
    ]


def test_invoice_audit_does_not_invent_work_from_unassessed_notes():
    data = packet("Advised OEM control board replacement.", ["Diagnostic fee"])
    assert data["questions"] == []
    assert data["invoice_coverage"][0]["assessment"] == "outside_material_rules"


def test_void_unknown_parts_are_visible_but_not_presented_as_active():
    data = packet("Did not change blower motor.", ["VOID: Blower motor"])
    assert data["questions"] == []
    assert data["invoice_coverage"][0]["assessment"] == "inactive"


def test_quantity_labeled_part_with_warranty_cue_needs_office_review():
    [q] = packet("Returned for capacitor under prior warranty.", ["45/5 capacitor — qty 1 — $240"])["questions"]
    assert q["code"] == "verify_coverage"
    assert [ref["line"] for ref in q["technician_notes"]] == [1]


def test_warranty_with_explicit_zero_charge_and_performed_work_not_a_paid_exception():
    data = packet("Replaced capacitor under warranty.", ["Capacitor replacement — qty 1 — $0.00"])
    assert data["questions"] == []


def test_quantity_labeled_known_part_does_not_prove_performed_work():
    [q] = packet("Inspected contactor. Working normally.", ["24V contactor — qty 1"])["questions"]
    assert q["code"] == "confirm_billed_work"


def test_a_service_label_does_not_hide_an_unassessed_item():
    data = packet("Diagnosed overheating.", ["Diagnostic fee — control board upgrade"])
    assert data["invoice_coverage"][0]["assessment"] == "unassessed"
    assert data["status"] == "review_needed"


@pytest.mark.parametrize("draft", [
    "Capacitor replacement; low-ambient control kit",
    "Capacitor replacement + control board",
    "Capacitor replacement & control board",
    "Capacitor — $0 warranty credit; capacitor — $250",
    "VOID: Capacitor replacement\nCompressor — $250",
    "VOID: Capacitor replacement\r\nCompressor — $250",
])
def test_combined_invoice_row_requires_one_office_question(draft):
    data = packet("Replaced capacitor.", [draft])
    assert data["status"] == "review_needed"
    assert data["invoice_coverage"][0]["assessment"] == "compound_unassessed"
    [question] = data["questions"]
    assert question["code"] == "separate_compound_lines"
    assert question["invoice_items"] == [{"line": 1, "text": draft}]


def test_rating_and_quantity_punctuation_do_not_create_a_bundle():
    data = packet("Replaced capacitor.", ["45/5 capacitor, 440 VAC — qty 1 — $30"])
    assert data["questions"] == []
    assert data["invoice_coverage"][0]["assessment"] == "checked_by_limited_rules"


def test_unknown_item_can_get_a_source_linked_office_question_without_clearance():
    data = packet("Setup complete.\nOwner-supplied zone damper fitted.", ["Zone damper — qty 1 — $60"])
    [q] = data["questions"]
    assert q["code"] == "confirm_customer_supply"
    assert q["technician_notes"] == [{"line": 2, "text": "Owner-supplied zone damper fitted."}]
    assert q["invoice_items"][0]["line"] == 1
    assert data["status"] == "review_needed"
    assert data["invoice_coverage"][0]["assessment"] == "unassessed"


def test_policy_in_adjacent_clause_is_not_borrowed():
    [q] = packet("Warranty visit for the fan; installed zone damper separately.", ["Zone damper — $60"])["questions"]
    assert q["code"] == "review_unassessed_material"
    assert q["technician_notes"] == []


def test_generic_quoted_work_question_links_source_and_exact_draft():
    [q] = packet("Quoted an outdoor disconnect only.", ["Outdoor disconnect — qty 1 — $99"])["questions"]
    assert q["code"] == "confirm_unperformed_work"
    assert q["technician_notes"][0]["line"] == 1
    assert q["invoice_items"][0]["line"] == 1


def test_reused_descriptions_do_not_assign_uncertain_policy_to_two_lines():
    [q] = packet("Quoted an outdoor disconnect only.", ["Outdoor disconnect — $99", "Outdoor disconnect — $90"])["questions"]
    assert q["code"] == "review_unassessed_material"
    assert [ref["line"] for ref in q["invoice_items"]] == [1, 2]


def test_two_possible_reasons_abstain_rather_than_guess_which_applies():
    [q] = packet("Quoted the zone damper.\nZone damper warranty requested.", ["Zone damper — $60"])["questions"]
    assert q["code"] == "review_unassessed_material"


def test_common_noun_cannot_link_a_different_item():
    [q] = packet("The pressure switch was quoted.", ["Float switch — $75"])["questions"]
    assert q["code"] == "review_unassessed_material"


def test_literal_count_match_cites_exact_note_and_keeps_signoff():
    data = packet("Arrived 8 AM.\nInstalled 2 zone dampers.", ["Zone dampers — qty 2 — $60"])
    assert data["questions"] == []
    assert data["invoice_coverage"][0]["assessment"] == "literal_count_matches"
    assert data["invoice_coverage"][0]["technician_note"] == {
        "line": 2, "text": "Installed 2 zone dampers.",
    }
    assert "office signoff still required" in data["copy_text"]


@pytest.mark.parametrize("note", [
    "Installed 1 zone dampers.",
    "Quoted 2 zone dampers.",
    "Never installed 2 zone dampers.",
    "Previously installed 2 zone dampers.",
    "Installed 2 zone dampers for Unit C.",
    "Installed 2 zone dampers.\nCorrection: zone dampers were not installed.",
    "Installed 2 original zone dampers.",
    "Installed 2 zone dampers with duct shields.",
])
def test_nonliteral_or_contested_count_is_not_cleared(note):
    data = packet(note, ["Zone dampers — qty 2 — $60"])
    assert data["questions"]
    assert data["invoice_coverage"][0]["assessment"] == "unassessed"
    assert "technician_note" not in data["invoice_coverage"][0]


def test_duplicate_literal_drafts_are_not_one_match():
    data = packet("Installed 2 zone dampers.", ["Zone dampers — qty 2", "Zone dampers — qty 2"])
    assert data["questions"]
    assert all(row["assessment"] == "unassessed" for row in data["invoice_coverage"])


def test_literal_count_cannot_override_job_level_warranty_scope():
    data = packet("Warranty callback; no charge.\nInstalled 2 zone dampers.", ["Zone dampers — qty 2 — $60"])
    assert data["questions"]
    assert data["invoice_coverage"][0]["assessment"] == "unassessed"
