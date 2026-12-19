"""Source-linked closeout questions for synthetic, human-reviewed jobs."""

import re

from app.gatekeeper import Job, TERMS, _completed_clauses, _keyword_present, review_job

_INACTIVE = re.compile(
    r"^\s*(?:\[\s*)?(?:void(?:ed)?|cancel(?:led|ed)|quote(?:d)?(?:\s+only)?|estimate(?:\s+only)?)"
    r"(?:\s*\]\s*(?=\S)|\s*[:–—-]\s*|\s+only\b|\s*$)",
    re.IGNORECASE,
)
_PART_WORK = re.compile(r"\b(?:replac(?:e|ed|ement)|install(?:ed|ation)?|swapped|fitted)\b", re.I)
_DIAGNOSTIC = re.compile(r"\b(?:diagnostic|test(?:ed|ing)?|inspection|check(?:ed|ing)?)\b", re.I)
_CORRECTION = re.compile(r"^\s*(?:correction|amendment|retraction|update)\s*:", re.I)
_UNCERTAIN_INVOICE = re.compile(
    r"\b(?:credit|refund|deposit|allowance|pending|not charged|no charge)\b", re.I
)


def closeout_packet(job: Job) -> dict:
    """Return a human-review packet; never propose or approve an invoice edit."""
    invoice = list(job.invoice_items)
    active = [not _INACTIVE.search(line) for line in invoice]
    notes = job.technician_notes.splitlines()
    flags = review_job(
        job.model_copy(update={"invoice_items": [line if on else "" for line, on in zip(invoice, active)]})
    )
    questions = []
    corrections = set()

    def source(lines, number):
        return {"line": number, "text": lines[number - 1]}

    def add(code, item, follow_up, note_lines=(), invoice_lines=()):
        questions.append({
            "code": code,
            "item": item,
            "question": follow_up,
            "technician_notes": [source(notes, n) for n in note_lines],
            "invoice_items": [source(invoice, n) for n in invoice_lines],
        })

    for item, aliases in TERMS.items():
        mentioned = [n for n, line in enumerate(notes, 1) if _keyword_present(line.lower(), aliases)]
        performed = [n for n, line in enumerate(notes, 1) if _completed_clauses(line.lower(), item, aliases)]
        matching = [n for n, line in enumerate(invoice, 1) if _keyword_present(line.lower(), aliases)]
        excluded = [n for n in matching if not active[n - 1]]
        usable = [n for n in matching if active[n - 1]]
        correction_rows = [n for n in mentioned if _CORRECTION.search(notes[n - 1])]
        # A corrected explicit positive after diagnostic-only history is usable.
        # A correction after performed evidence is not resolved by guessing which
        # equipment or operation the correction was meant to supersede.
        conflicting = [n for n in correction_rows if n not in performed and any(p < n for p in performed)]
        if conflicting:
            corrections.add(item)
            add("clarify_correction", item, f"Which cited note describes what actually happened to the {item}?",
                sorted(set(performed + conflicting)), usable + excluded)
            continue

        possible_work_rows = (
            usable if item == "refrigerant"
            else [n for n in usable if _PART_WORK.search(invoice[n - 1]) and not _DIAGNOSTIC.search(invoice[n - 1])]
        )
        if not performed:
            ambiguous_rows = [n for n in possible_work_rows if _UNCERTAIN_INVOICE.search(invoice[n - 1])]
            work_rows = [n for n in possible_work_rows if n not in ambiguous_rows]
            if work_rows:
                add("confirm_billed_work", item, f"Which job note confirms the billed {item} work was performed?",
                    mentioned, work_rows)
            if ambiguous_rows:
                add("clarify_invoice_disposition", item, f"Are the cited {item} lines active charges or adjustments?",
                    mentioned, ambiguous_rows)
        elif item in flags["possible_omissions"] or (
            item != "refrigerant" and usable and all(
                _DIAGNOSTIC.search(invoice[n - 1]) and not _PART_WORK.search(invoice[n - 1]) for n in usable
            )
        ):
            add("reconcile_completed_work", item,
                f"Which active line or documented billing exception covers the completed {item} work?",
                performed, sorted(excluded + usable))

    if "refrigerant" not in corrections:
        refrigerant_evidence = [
            n for n, line in enumerate(notes, 1)
            if _completed_clauses(line.lower(), "refrigerant", TERMS["refrigerant"])
        ]
        for entry in flags["quantity_discrepancies"]:
            add("reconcile_quantity", "refrigerant",
                f"Why does the {entry['grade']} line list {entry['invoiced_lb']} lb when the note records {entry['observed_lb']} lb?",
                refrigerant_evidence, [entry["invoice_line_number"]])
        for entry in flags["needs_verification"]:
            add("verify_grade_and_quantity", "refrigerant",
                "What refrigerant grade and net pounds should be verified against the cited job and draft lines?",
                refrigerant_evidence, entry["invoice_line_numbers"])

    message = ["ShopClose review: human signoff required."]
    for entry in questions:
        message.append(entry["question"])
        for ref in entry["technician_notes"]:
            message.append(f"  Job note {ref['line']}: {ref['text']}")
        for ref in entry["invoice_items"]:
            message.append(f"  Draft line {ref['line']}: {ref['text']}")
    if not questions:
        message.append("No rule flags. This does not certify the invoice.")
    return {
        "job_id": job.job_id,
        "status": "review_needed" if questions else "no_rule_flags",
        "requires_human_approval": True,
        "questions": questions,
        "copy_text": "\n".join(message),
    }
