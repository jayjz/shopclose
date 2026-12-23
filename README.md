# ShopClose

ShopClose is a synchronous, in-memory FastAPI demo for reviewing possible HVAC invoice omissions. Submit a synthetic job ID, technician notes, and invoice items. The demo compares those fields using a small keyword list and returns possible omissions for a person to review. A match is a review prompt, not proof that work was performed or should be billed.

## Run the synthetic demo locally

Use Python 3.12. From the checkout, create and activate a virtual environment, then run:

```sh
python -m pip install --require-hashes -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open [the local API docs](http://127.0.0.1:8000/docs). Try `GET /health` or submit one of the [synthetic fixtures](fixtures/) to `POST /review`. The missing-charge fixture flags refrigerant; the clean fixture returns no rule flags.

**Localhost and synthetic data only.** This demo has no authentication, database, persisted review evidence, approval workflow, field-service integrations, or invoice write-back. Do not expose it to a network or enter real customer data. See the [security policy](SECURITY.md).

## Verify

```sh
python -m pytest -q
```

The tests exercise health, a possible omission, a clean invoice, and invalid request handling. CI runs the same tests on Linux with Python 3.12. To regenerate the hash-pinned lock after editing `requirements.in`, use `uv pip compile --python-version 3.12 --universal --generate-hashes requirements.in -o requirements.txt`, then install it in a clean environment and rerun the tests.

## Offline closeout walkthrough

After installing the locked development dependencies, run `python -m app.demo_closeout`. It prints four invented job reviews and their exact note and invoice excerpts, including a partial billing mismatch and a credit reversal that needs human review. The demo neither sends requests nor edits invoices or records. No flags does not mean the invoice is certified.

### Copy a closeout review packet

For the synthetic demo, `POST /review-packet` accepts the same JSON as
`POST /review`. It leaves that original endpoint unchanged. Paste the
packet’s `copy_text` into your own review notes, or use the structured
`questions` list. Each question contains the original note/draft line text
and its one-based position. The packet separates machine-checked materials
from items it cannot assess. The office gets a separate coverage question
for unassessed draft lines; that does not imply a billing error. When a distinct
part phrase and an explicit coverage or work-status cue occur in the same
note clause, the packet can show that excerpt as a question. It does not
clear the item or treat a guessed match as proof. Labor and
service rows are visibly outside the material check, not approved. Nothing
is sent or written back automatically.

```powershell
$job = @{
  job_id = 'synthetic-001'
  technician_notes = "Tested contactor; readings normal.`nReplaced the capacitor."
  invoice_items = @('Contactor replacement', 'VOID: Capacitor replacement')
} | ConvertTo-Json
(Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/review-packet `
    -ContentType 'application/json' -Body $job).copy_text
```

Use invented data only. This is a narrow rules-based demo, not an invoice
validator. A human must confirm shop policy, equipment identity, coverage,
and actual work before billing. A packet with no flags does not approve it.
