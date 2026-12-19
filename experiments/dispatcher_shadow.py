"""Synthetic dispatcher shadow: identical evidence, flat search vs exact index.

This is a computational comparison, never a field-time or billing decision.
Run with: python -B experiments/dispatcher_shadow.py
"""
from collections import defaultdict
from dataclasses import dataclass
import json


@dataclass(frozen=True)
class Event:
    ref: str
    ticket: str
    row: str
    kind: str
    issuer: str
    sequence: int
    supersedes: str = ""


def decide(events):
    # Event inputs represent role-checked records in a simulation only.
    relevant = [e for e in events if e.issuer == "approval_record"]
    if len({e.ref for e in relevant}) != len(relevant):
        return "review_conflict"
    approvals = {e.ref: e for e in relevant if e.kind == "approve"}
    revocations = [e for e in relevant if e.kind == "revoke"]
    if any(e.supersedes not in approvals or
           approvals[e.supersedes].sequence >= e.sequence for e in revocations):
        return "review_conflict"
    active = set(approvals) - {e.supersedes for e in revocations}
    if len(active) > 1 or any(e.kind not in {"approve", "revoke"} for e in relevant):
        return "review_conflict"
    if active:
        return "evidence_found"
    return "review_revoked" if approvals else "review_missing"


def compare(ticket, rows, events):
    index = defaultdict(list)
    for e in events:
        index[e.ticket, e.row].append(e)
    raw = [[e for e in events if (e.ticket, e.row) == (ticket, row)] for row in rows]
    organized = [index[ticket, row] for row in rows]
    assert raw == organized, "the two arms must expose identical evidence"
    outcomes = [decide(group) for group in raw]
    assert outcomes == [decide(group) for group in organized]
    return outcomes, len(events) * len(rows), len(events) + len(rows)


def run():
    def event(ref, kind="approve", *, ticket="J-41", row="R1",
              issuer="approval_record", sequence=1, supersedes=""):
        return Event(ref, ticket, row, kind, issuer, sequence, supersedes)

    cases = [
        ("exact-source", [event("a")], "evidence_found"),
        ("wrong-ticket", [event("a", ticket="J-42")], "review_missing"),
        ("wrong-row", [event("a", row="R2")], "review_missing"),
        ("technician-report-only", [event("a", issuer="note")], "review_missing"),
        ("no-source", [], "review_missing"),
        ("explicit-revocation", [event("a"), event("b", "revoke", sequence=2, supersedes="a")], "review_revoked"),
        ("missing-predecessor", [event("b", "revoke", sequence=2, supersedes="a")], "review_conflict"),
        ("out-of-order-export", [event("b", "revoke", sequence=2, supersedes="a"), event("a")], "review_revoked"),
        ("same-sequence", [event("a"), event("b", "revoke", supersedes="a")], "review_conflict"),
        ("conflicting-active-approvals", [event("a"), event("b", sequence=2)], "review_conflict"),
        ("duplicate-source-id", [event("a"), event("a")], "review_conflict"),
        ("wrong-row-revocation", [event("a"), event("b", "revoke", row="R2", sequence=2, supersedes="a")], "evidence_found"),
    ]
    receipts = []
    for name, records, expected in cases:
        got, flat, indexed = compare("J-41", ["R1"], records)
        assert got == [expected], (name, got, expected)
        receipts.append({"case": name, "observed_in_both": got[0]})
    rows = ["R" + str(n) for n in range(1, 7)]
    records = [event("a"+str(n), row=row) for n, row in enumerate(rows)]
    records += [event("x"+str(n), ticket="OTHER", row="R1") for n in range(18)]
    got, flat, indexed = compare("J-41", rows, records)
    assert got == ["evidence_found"] * 6 and (flat, indexed) == (144, 30)
    print(json.dumps({"data": "synthetic", "cases": receipts,
                      "six_row_source_operations": {"flat_scan": flat, "index": indexed}},
                     indent=2))


if __name__ == "__main__":
    run()
