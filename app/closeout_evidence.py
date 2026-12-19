"""Conservative note hints for draft material outside the recognized catalog."""
import re

_DESCRIPTOR_END = re.compile(r"\s+[—–-]\s+|\bqty\s*[:=]?\s*\d", re.I)
_CLAUSE_BOUNDARY = re.compile(r"[.!?;](?=\s|$)|[—–]")
_WORD = re.compile(r"[a-z]{2,}", re.I)
_STOP = {"and", "the", "for", "with", "type", "new", "part", "replacement", "assembly", "only", "mm", "in"}
_SIGNALS = (
    ("confirm_customer_supply", re.compile(
        r"\b(?:(?:customer|owner|homeowner)[-'’ ]+(?:s\s+)?(?:own|supplied|provided)|(?:customer|owner|homeowner)\s+(?:bought|provided))\b",
        re.I),
     "Does shop policy authorize a material charge on draft line {line}, given the customer-supply note?"),
    ("confirm_warranty_scope", re.compile(r"\b(?:warranty|guarantee|callback|no charge)\b", re.I),
     "Does the cited warranty or callback cover draft line {line}?"),
    ("confirm_unperformed_work", re.compile(
        r"\b(?:not\s+(?:installed|replaced|used|replacing)|no\b.{0,55}\binstalled|"
        r"stayed\s+(?:on|in)|left\s+(?:on|in)|seized|stopped|attempted|quoted|estimate|not yet signed|"
        r"recommended|planned|deferred)\b", re.I),
     "Was the work on draft line {line} completed, or should the office verify whether it belongs on the draft?"),
)


def material_anchor(draft_line: str) -> tuple[str, ...]:
    description = _DESCRIPTOR_END.split(draft_line, maxsplit=1)[0]
    words = [word.casefold() for word in _WORD.findall(description) if word.casefold() not in _STOP]
    return tuple(words[-2:]) if len(words) >= 2 and words[-2] != words[-1] else ()


def linked_draft_hint(anchor, note_lines):
    """Return only a directly supported question; never clear or change a charge."""
    if not anchor:
        return None
    pattern = re.compile(r"\b" + r"\s+".join(map(re.escape, anchor)) + r"\b", re.I)
    matched = {}
    for number, text in enumerate(note_lines, 1):
        for clause in _CLAUSE_BOUNDARY.split(text):
            part = pattern.search(clause)
            if not part:
                continue
            for code, signal, question in _SIGNALS:
                # A distant policy keyword on the same line is not usable.
                if any(max(hit.start() - part.end(), part.start() - hit.end(), 0) <= 42
                       for hit in signal.finditer(clause)):
                    matched.setdefault((code, question), set()).add(number)
    if len(matched) != 1:
        return None
    (code, question), numbers = next(iter(matched.items()))
    return code, question, sorted(numbers)
