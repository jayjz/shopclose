# ShopClose Warm Field Editorial

Open `index.html` directly in a desktop or mobile browser with JavaScript enabled. All six records, names, estimates and source excerpts are synthetic. The prototype runs from its three local files. Reload to return to the full queue and T-504.

## Dispatcher walkthrough

1. Open **Apex HVAC**. Rev 1 lists $420.00. The current Rev 2 lists $605.00 including a proposed two-hour flush. The estimate describes the scope. Completion is still unresolved.
2. Open **Source notes** to inspect the individual estimate lines and the subsequent hold at **T-504 / Desk log / L7**. The completed-flush note belongs to **T-508 / Field note / L3** and carries an Excluded label.
3. Return to **Workspace** and activate **Copy question**. The browser reports clipboard success or offers manual selection if clipboard access fails. The action copies only the displayed question. Billing remains on hold.
4. Select **Review**, then **Midtown Cooling**. Its question and citations refer to T-505. Select **Excluded** to see the Cedar file, which lacks a usable source or an identified technician for a directed question.
5. Use Tab and Shift+Tab to navigate. Enter or Space activates a focused button. Selecting a ticket focuses its dossier heading. On narrow screens, scroll the queue sideways or tab through its tickets.

## Repeatable verification

From the repository root, pass an installed Chromium executable to the dependency-free verifier. Node 22 or later is required only for this check.

```powershell
node experiences/warm-editorial/verify.mjs "C:\path\to\chrome.exe"
```

The verifier uses a disposable Chromium profile under this directory and controls it through a local debugging port. It opens the HTML file directly, checks the page's resource requests and console, and regenerates the full-page PNG files in `captures/`. The clipboard test double exercises success, denial, and delayed completion without changing the system clipboard.

The checks exercise keyboard activation, visible keyboard focus, queue membership, selection across filters, both views for every ticket, exact exclusion citations, the late hold, question availability, and reset on reload. They inspect the rendered dossier controls and check the runtime script for persistence and transport APIs. At 1366, 390 and 320 CSS pixels they check document width and the selected card's visibility.

The existing Python suite can be run with `py -3.12 -B -m pytest -q -p no:cacheprovider` on Windows with the repository test environment available.

## Screenshot critique

The reference gives about one third of the workspace to the queue. The desktop capture keeps that proportion, the centered graphite navigation, paired estimates and an amber question panel. The serif dossier heading is a deliberate editorial variation. The evidence register uses more vertical space than the reference's price list so the dispatcher can read the missing completion record, late hold and foreign-ticket citation together.

The first narrow capture showed a different queue card from the open dossier. The final layout centers the selected card on small screens, with adjacent cards visible for navigation. At 320px the revision labels stack, and long citations wrap within their rows. The document scrolls vertically.

## Verification scope

Chromium was exercised using local files on Windows. Clipboard availability in an actual browser depends on its permissions. The captures and automation do not establish behavior in other browser engines or with a screen reader. All app state is in memory. The workspace has no invoice authorization, customer contact, or persistence operation.
