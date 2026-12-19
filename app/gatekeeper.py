import re

from pydantic import BaseModel, Field

from app.refrigerant import compare_refrigerant


class Job(BaseModel):
    job_id: str
    technician_notes: str
    invoice_items: list[str] = Field(default_factory=list)


TERMS = {
    "capacitor": ("capacitor", "cap replacement"),
    "refrigerant": ("refrigerant", "r-410a", "r410a", "r 410a", "r-454b", "r454b", "r 454b"),
    "contactor": ("contactor",),
}


# Split only where a new action is apparent. "Did not replace capacitor and
# contactor" stays negated; "did not replace capacitor, but installed contactor"
# has separate evidence for the second item. Decimal points do not end clauses.
_ACTION = r"(?:replac|install|add|charg|top|us|test|inspect|check|recommend|consider|skip|avoid|recover|remov)\w*"
_CLAUSE_SPLIT = re.compile(
    rf"[;\n!?]+|\.(?!\d)|"
    rf"\s*(?:,\s*)?\b(?:and|but|then|however)\s+(?=(?:did not |never |not )?{_ACTION}\b)|"
    rf",\s*(?=(?:did not |never |not )?{_ACTION}\b)",
    re.IGNORECASE,
)
_NOT_PERFORMED = re.compile(
    r"\b(?:did not|didn't|never|not|no|skipped|avoided|declined|deferred|would|will|"
    r"should|recommend(?:ed|s|ation)?|consider(?:ed|s)?|planned|needs?|"
    r"if|quote(?:d)?|previously|prior visit)\b", re.IGNORECASE
)
_PERFORMED = {
    "capacitor": re.compile(r"\b(?:replaced|installed|swapped|fitted)\b", re.IGNORECASE),
    "contactor": re.compile(r"\b(?:replaced|installed|swapped|fitted)\b", re.IGNORECASE),
    "refrigerant": re.compile(r"\b(?:added|charged|topped up|used)\b", re.IGNORECASE),
}


def _keyword_present(text: str, keywords: tuple[str, ...]) -> bool:
    return any(re.search(rf"(?<!\w){re.escape(word)}(?!\w)", text) for word in keywords)


_OBJECT_END = re.compile(
    r",|\b(?:but|except|after|before|because|while|although|to|with|without|not|no)\b|"
    r"\b(?:and|or)\s+(?=[^,;!?\n]{0,90}\b(?:was|were|tested|recovered|checked|inspected|removed|returned)\b)",
    re.IGNORECASE,
)


def _completed_clauses(notes: str, item: str, keywords: tuple[str, ...]) -> list[str]:
    evidence = []
    for clause in _CLAUSE_SPLIT.split(notes):
        for action in _PERFORMED[item].finditer(clause):
            if _NOT_PERFORMED.search(clause[:action.start()]):
                continue
            objects = _OBJECT_END.split(clause[action.end():], maxsplit=1)[0]
            if _keyword_present(objects, keywords):
                evidence.append((clause[:action.end()] + objects).strip())
                break
    return evidence


def review_job(job: Job) -> dict:
    notes = job.technician_notes.lower()
    billed = " ".join(job.invoice_items).lower()
    refrigerant = TERMS["refrigerant"]
    quantity_discrepancies, needs_verification = compare_refrigerant(
        _completed_clauses(notes, "refrigerant", refrigerant),
        [(n, line) for n, line in enumerate(job.invoice_items, 1)
         if _keyword_present(line.lower(), refrigerant)],
    )
    possible_omissions = []
    for item, keywords in TERMS.items():
        mentioned = bool(_completed_clauses(notes, item, keywords))
        invoiced = _keyword_present(billed, keywords)
        if mentioned and not invoiced:
            possible_omissions.append(item)

    requested_review = bool(possible_omissions or quantity_discrepancies or needs_verification)
    return {
        "job_id": job.job_id,
        "status": "review_needed" if requested_review else "no_rule_flags",
        "possible_omissions": possible_omissions,
        "quantity_discrepancies": quantity_discrepancies,
        "needs_verification": needs_verification,
        "requires_human_approval": True,
    }
