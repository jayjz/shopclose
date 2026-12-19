# Dispatcher shadow: structural baseline

This is a synthetic computational shadow, not a human trial. No public customer records or invoices are copied into this repository. Public workflow references: [VA work-order closeout](https://www.va.gov/vdl_test/documents/Financial_Admin/Engineering/enus7_0a.pdf#page=47) and [Jobber visit checklists](https://help.getjobber.com/en/articles/checklists/). A public HVAC service invoice shows the document shape, not an independent approval timeline.

Run: `python -B experiments/dispatcher_shadow.py`.

Both conditions receive the same set of approval events. The flat arm scans each record for each row; the indexed arm organizes by exact ticket and draft row. Both must present identical in-scope evidence and get identical dispositions. In the six-row, 24-record scenario, naive repeated scans perform 144 comparisons; building and reading an index uses 24 insertions and six lookups. These are algorithmic operations, not comparable units of human effort or proof of savings.

`evidence_found` means a synthetic approval record was located, not that a charge is payable. No credential, connector, real approval source, ERP writes, regex behavior or product endpoints are added.

Next measurement: run the flat and indexed presentations on independently labeled matched pairs with one authorized dispatcher, randomize order, and count correct dispositions, avoidable holds, follow-up specificity and time separately. If the evidence is missing, both arms must flag it rather than invent it. If the index is not tied to the exact source revision or real operator decisions do not improve, do not ship.
