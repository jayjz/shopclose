"""Source-linked closeout questions for synthetic, human-reviewed jobs."""

import re
from collections import Counter

from app.closeout_evidence import linked_draft_hint, matched_count_evidence, material_anchor
from app.gatekeeper import Job, TERMS, _completed_clauses, _keyword_present, review_job
from app.refrigerant import _explicit_pair

_INACTIVE = re.compile(
    r"^\s*(?:\[\s*)?(?:void(?:ed)?|cancel(?:led|ed)|quote(?:d)?(?:\s+only)?|estimate(?:\s+only)?)"
    r"(?:\s*\]\s*(?=\S)|\s*[:–—-]\s*|\s+only\b|\s*$)",
    re.IGNORECASE,
)
_PART_WORK = re.compile(r"\b(?:replac(?:e|ed|ement)|install(?:ed|ation)?|swapped|fitted)\b", re.I)
_COMPOUND_ROW = re.compile(r"(?<=\S)[ \t]*(?:[;\r\n]+|[ \t][+&][ \t])[ \t]*(?=\S)")
_LINE_CHARGE = re.compile(r"\bqty\s*[:=]?\s*\d|\$\s*[1-9]", re.I)
_WARRANTY_MENTION = re.compile(r"\b(?:warrant(?:y|ies)|callback|customer[- ]supplied|customer(?:'|’)s own)\b", re.I)
_FREE_LINE = re.compile(r"\b(?:no charge|not charged|zero charge)\b|\$\s*0(?:\.0{1,2})?(?![\d.])", re.I)
_DIAGNOSTIC = re.compile(r"\b(?:diagnostic|test(?:ed|ing)?|inspection|check(?:ed|ing)?)\b", re.I)
_CORRECTION = re.compile(r"^\s*(?:correction|amendment|retraction|update)\s*:", re.I)
_SCOPE = re.compile(r"\b(?:unit|system|equipment|rtu|ahu)\s*[-#:]?\s*([a-z]|[a-z]?\d+)(?!\w)", re.I)
# These are review categories, not inferred proof of payment or completion.
_SERVICE_ONLY = re.compile(
    r"\s*(?:diagnostic(?:\s+(?:fee|labor))?|labor|service call|after[- ]hours dispatch|seasonal tune[- ]up)"
    r"\s*(?:(?:[—–]|\s+-\s+)\s*(?:qty\s*\d+|\d+(?:\.\d+)?\s*hr|\$\s*\d+(?:\.\d{2})?)\s*)*\.?\s*$",
    re.I,
)
_CAP_CORRECTION = re.compile(r"\bcap\b", re.I)
_RECOVERY = re.compile(r"\b(?:recover(?:y|ed|ing)?|reclaim(?:ed)?)\b", re.I)
_ADDITION = re.compile(r"\b(?:recharg(?:e|ed|ing)|add(?:ed|ition)?|top(?:ped)? up|charge)\b", re.I)
_UNCERTAIN_INVOICE = re.compile(
    r"\b(?:credit|refund|deposit|allowance|pending|not charged|no charge)\b", re.I
)


def _scopes(text):
    return {match.lower() for match in _SCOPE.findall(text)}


def _recovery_only(text):
    return _RECOVERY.search(text) and not _ADDITION.search(text)


def _recovered_pair(note):
    """Match only a plainly recorded recovery, not an addition or a negation."""
    clause = re.match(r"^\s*(?:tech\s*:\s*)?recovered\s+([^;]+)", note, re.I)
    return _explicit_pair(clause[1].strip(" .")) if clause else None


def _billed_recovery_pair(line):
    # Only the exact known description is removed; all other text stays in
    # scope for the existing conservative grade/quantity parser.
    return _explicit_pair(re.sub(r"\brecovery service\b[,]?\s*", " ", line, flags=re.I))


def closeout_packet(job: Job) -> dict:
    """Return a human-review packet; never propose or approve an invoice edit."""
    invoice = list(job.invoice_items)
    compound = {n for n, line in enumerate(invoice, 1) if _COMPOUND_ROW.search(line)}
    active = [n not in compound and not _INACTIVE.search(line) for n, line in enumerate(invoice, 1)]
    notes = job.technician_notes.splitlines()
    # An explicit recovery service is not an added-material quantity row.
    # Preserve its ordinal with a placeholder rather than reindexing later rows.
    flags = review_job(job.model_copy(update={
        "invoice_items": [
            line if on and not (_keyword_present(line.lower(), TERMS["refrigerant"]) and _recovery_only(line)) else ""
            for line, on in zip(invoice, active)
        ],
    }))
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
        excluded = [n for n in matching if n not in compound and not active[n - 1]]
        compound_matches = [n for n in matching if n in compound]
        usable = [n for n in matching if active[n - 1]]
        correction_rows = [
            n for n, line in enumerate(notes, 1)
            if _CORRECTION.search(line) and (n in mentioned or (item == "capacitor" and _CAP_CORRECTION.search(line)))
        ]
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
            else [n for n in usable if (_PART_WORK.search(invoice[n - 1]) or _LINE_CHARGE.search(invoice[n - 1]))
                  and not _DIAGNOSTIC.search(invoice[n - 1])]
        )
        if item == "refrigerant":
            recovery_rows = [n for n in possible_work_rows if _recovery_only(invoice[n - 1])]
            possible_work_rows = [n for n in possible_work_rows if n not in recovery_rows]
            recovery_notes = [n for n in mentioned if _RECOVERY.search(notes[n - 1])]
            source_pair = _recovered_pair(notes[recovery_notes[0] - 1]) if len(recovery_notes) == 1 else None
            bill_pair = _billed_recovery_pair(invoice[recovery_rows[0] - 1]) if len(recovery_rows) == 1 else None
            if recovery_rows and (source_pair is None or source_pair != bill_pair):
                add("reconcile_recovery", item, "Which job note confirms the grade and quantity on the cited recovery service?",
                    recovery_notes or mentioned, recovery_rows)
            # Recovery only is never proof of a material-addition charge.

        # Coverage cues deserve an office decision even if the draft merely
        # lists the part and quantity without a replacement/install verb.
        policy_notes = [n for n in mentioned if _WARRANTY_MENTION.search(notes[n - 1])]
        paid_rows = [n for n in possible_work_rows if not _FREE_LINE.search(invoice[n - 1])]
        if policy_notes and paid_rows:
            add("verify_coverage", item,
                f"Which shop policy or customer authorization supports charging for the cited {item} line?",
                policy_notes, paid_rows)
            continue

        if item != "refrigerant" and performed and possible_work_rows:
            all_scopes = set().union(*(_scopes(notes[n - 1]) for n in mentioned))
            performed_scopes = set().union(*(_scopes(notes[n - 1]) for n in performed))
            billed_scopes = [_scopes(invoice[n - 1]) for n in possible_work_rows]
            scope_mismatch = [n for n, scopes in zip(possible_work_rows, billed_scopes)
                              if scopes and not scopes <= performed_scopes]
            unscoped_rows = [n for n, scopes in zip(possible_work_rows, billed_scopes)
                             if not scopes and len(all_scopes) > 1]
            if scope_mismatch or unscoped_rows:
                add("confirm_equipment", item, f"Which equipment had the billed {item} work performed?",
                    mentioned, sorted(set(scope_mismatch + unscoped_rows)))
                continue
            explicit_scopes = [next(iter(s)) for s in billed_scopes if len(s) == 1]
            if len(possible_work_rows) > 1 and (
                len(explicit_scopes) != len(possible_work_rows) or len(set(explicit_scopes)) != len(explicit_scopes)
            ):
                add("confirm_distinct_work", item, f"Which separate completed {item} work does each cited draft line cover?",
                    performed, possible_work_rows)
                continue

        if not performed:
            ambiguous_rows = [n for n in possible_work_rows if _UNCERTAIN_INVOICE.search(invoice[n - 1])]
            work_rows = [n for n in possible_work_rows if n not in ambiguous_rows]
            if work_rows:
                add("confirm_billed_work", item, f"Which job note confirms the billed {item} work was performed?",
                    mentioned, work_rows)
            if ambiguous_rows:
                add("clarify_invoice_disposition", item, f"Are the cited {item} lines active charges or adjustments?",
                    mentioned, ambiguous_rows)
        elif (item in flags["possible_omissions"] and not compound_matches) or (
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

    # Unassessed material cannot hide behind a no-flags verdict. The reviewer
    # owns catalog/receipt matching; this is not a question for the technician.
    unassessed = [
        n for n, line in enumerate(invoice, 1)
        if active[n - 1] and line.strip() and not _SERVICE_ONLY.search(line)
        and not any(_keyword_present(line.lower(), aliases) for aliases in TERMS.values())
    ]
    anchors = {n: material_anchor(invoice[n - 1]) for n in unassessed}
    anchor_count = Counter(anchors.values())
    unresolved = []
    matched_notes = {}
    for n in unassessed:
        anchor = anchors[n]
        # Shared descriptions cannot establish which draft row the note means.
        hint = linked_draft_hint(anchor, notes) if anchor_count[anchor] == 1 else None
        if hint:
            code, question, note_numbers = hint
            add(code, "out_of_scope", question.format(line=n), note_numbers, [n])
        else:
            evidence = matched_count_evidence(invoice[n - 1], notes) if anchor_count[anchor] == 1 else None
            if evidence is None:
                unresolved.append(n)
            else:
                matched_notes[n] = evidence
    cited = {r["line"] for question in questions for r in question["invoice_items"]}
    coverage = [
        {
            **source(invoice, n),
            "assessment": (
                "compound_unassessed" if n in compound
                else "inactive" if not active[n - 1]
                else "outside_material_rules" if _SERVICE_ONLY.search(line)
                else "literal_count_matches" if n in matched_notes
                else "unassessed" if n in unassessed or not line.strip()
                else "question_open" if n in cited
                else "checked_by_limited_rules"
            ),
            **({"technician_note": source(notes, matched_notes[n])} if n in matched_notes else {}),
        }
        for n, line in enumerate(invoice, 1)
    ]
    if compound:
        add("separate_compound_lines", "out_of_scope",
            "Can the office separate the cited draft rows into individual charges and adjustments?",
            invoice_lines=sorted(compound))
    if unresolved:
        add("review_unassessed_material", "out_of_scope",
            "Which cited draft lines can the office verify against the job record or shop pricebook?",
            invoice_lines=unresolved)

    message = ["ShopClose review: human signoff required."]
    for entry in questions:
        message.append(entry["question"])
        for ref in entry["technician_notes"]:
            message.append(f"  Job note {ref['line']}: {ref['text']}")
        for ref in entry["invoice_items"]:
            message.append(f"  Draft line {ref['line']}: {ref['text']}")
    for n, note_line in matched_notes.items():
        message.append(f"Draft line {n}: description and count match job note {note_line}; office signoff still required.")
        message.append(f"  Job note {note_line}: {notes[note_line - 1]}")
    if not questions:
        message.append("No rule flags. This does not certify the invoice.")
    return {
        "job_id": job.job_id,
        "status": "review_needed" if questions else "no_rule_flags",
        "requires_human_approval": True,
        "questions": questions,
        "invoice_coverage": coverage,
        "copy_text": "\n".join(message),
    }
