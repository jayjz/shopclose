"use strict";

// Authored synthetic excerpts. Line numbers refer to the named fixture document.
const tickets = [
  {
    id: "T-501", name: "Harbor Mechanical", wo: "WO-9938", tech: "Jules K.", state: "Hold",
    summary: "Dispatch fee disputed", issue: "A dispatch fee is listed while the fee dispute remains open.",
    notes: [
      ["Work order", 3, "Dispatch fee listed for the evening call."],
      ["Desk log", 5, "Customer disputed the dispatch fee. Hold this ticket.", "hold"]
    ],
    missing: "Resolution of the fee dispute",
    question: "Jules, where is the resolution of the disputed dispatch fee recorded for T-501?"
  },
  {
    id: "T-502", name: "Northside Air", wo: "WO-9940", tech: "Elena B.", state: "Review",
    summary: "Return visit unclear", issue: "The field note calls for a return visit. Its completion is undocumented.",
    notes: [["Field note", 4, "Return visit needed to verify the thermostat cycle."]],
    missing: "Return-visit completion note",
    question: "Elena, was the return visit on T-502 completed, and where is the thermostat check recorded?"
  },
  {
    id: "T-503", name: "Oak Street HVAC", wo: "WO-9941", tech: "Lee W.", state: "Hold",
    summary: "Parts coverage unresolved", issue: "The desk placed a hold while coverage for the replacement motor is checked.",
    notes: [["Parts note", 2, "Replacement motor listed. Coverage status unknown."], ["Desk log", 6, "Hold pending coverage review.", "hold"]],
    missing: "Coverage determination for the motor",
    question: "Lee, where is the coverage determination for the T-503 motor recorded?"
  },
  {
    id: "T-504", name: "Apex HVAC", wo: "WO-9942", tech: "Mike R.", state: "Hold",
    summary: "Rev 2 scope unconfirmed", issue: "The added coil flush is unconfirmed. A later desk note keeps billing on hold.",
    notes: [
      ["Estimate · Rev 1", 1, "Base repair & diagnostics · 1.5 hrs · $420.00"],
      ["Estimate · Rev 2", 1, "Base repair & diagnostics · 1.5 hrs · $420.00"],
      ["Estimate · Rev 2", 2, "Condenser coil flush · 2.0 hrs · $185.00"],
      ["Desk log", 7, "16:40 — Hold Rev 2. Confirm the added flush before billing.", "hold"]
    ],
    revisions: [
      {name: "Rev 1", label: "Superseded", scope: "Base repair & diagnostics", hours: "1.5 hrs", amount: "$420.00", lines: [0]},
      {name: "Rev 2", label: "Current", scope: "Base repair + coil flush", hours: "3.5 hrs", amount: "$605.00", lines: [1, 2]}
    ],
    excluded: {id: "T-508", doc: "Field note", line: 3, text: "Flush complete at west annex."},
    missing: "Completion note for the added flush",
    question: "Mike, was the 2.0-hour condenser coil flush on T-504 completed, and where is it documented?"
  },
  {
    id: "T-505", name: "Midtown Cooling", wo: "WO-9943", tech: "Remy S.", state: "Review",
    summary: "Labor duration missing", issue: "The technician recorded a fan adjustment without a labor duration.",
    notes: [["Field note", 3, "Adjusted the supply fan and checked airflow."]],
    missing: "Time spent on the fan adjustment",
    question: "Remy, how much time did the fan adjustment on T-505 take?"
  },
  {
    id: "T-506", name: "Cedar Facilities", wo: "WO-9945", tech: "Unassigned", state: "Excluded",
    summary: "Only attachment is off-ticket", issue: "The only attached note belongs to another ticket. This file has no usable field evidence.",
    notes: [], excluded: {id: "T-509", doc: "Visit note", line: 2, text: "Airflow check complete at the east office."},
    missing: "A field note belonging to T-506"
  }
];

const byId = id => document.getElementById(id);
const filters = ["All", "Hold", "Review", "Excluded"];
let filter = "All";
let selected = tickets[3];
let view = "workspace";

const paths = {
  file: '<path d="M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h5"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  exclude: '<circle cx="12" cy="12" r="8"/><path d="m7 17 10-10"/>',
  missing: '<path stroke-dasharray="3 3" d="M5 4h14v16H5z"/><path d="M9 12h6"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V4H4v12h4"/>',
  chat: '<path d="M4 4h16v12H9l-5 4z"/>',
  arrow: '<path d="M4 12h15m-5-5 5 5-5 5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5"/>'
};
function icon(name) {
  return '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">' + paths[name] + '</svg>';
}
// Only fixed, authored fixture fields enter this renderer. There is no import path.
function badge(label, kind) {
  return '<span class="badge ' + kind + '">' + label + '</span>';
}
function citation(id, doc, line) {
  return id + ' / ' + doc + ' / L' + line;
}
function noteRef(index) {
  const [doc, line] = selected.notes[index];
  return citation(selected.id, doc, line);
}
function excludedRef() {
  const e = selected.excluded;
  return citation(e.id, e.doc, e.line);
}
function visibleTickets() {
  return tickets.filter(t => filter === "All" || filter === t.state);
}
function renderQueue() {
  const visible = visibleTickets();
  byId("count").textContent = visible.length + (visible.length === 1 ? " ticket" : " tickets");
  byId("filters").innerHTML = filters.map(f => {
    const count = f === "All" ? tickets.length : tickets.filter(t => t.state === f).length;
    return '<button data-filter="' + f + '" aria-pressed="' + (filter === f) + '">' + f + ' <span>' + count + '</span></button>';
  }).join("");
  byId("queue").innerHTML = visible.map(t =>
    '<button class="ticket" data-ticket="' + t.id + '" aria-current="' + (t === selected) + '">' +
    '<span class="ticket-top"><span class="mono">' + t.id + '</span>' + badge(t.state, t.state.toLowerCase()) + '</span>' +
    '<strong>' + t.name + '</strong><span class="ticket-summary">' + t.summary + '</span></button>'
  ).join("");
  revealSelectedTicket();
}
function revealSelectedTicket() {
  const queue = byId("queue");
  if (queue.scrollWidth <= queue.clientWidth) return;
  const card = queue.querySelector('[aria-current="true"]').getBoundingClientRect();
  const box = queue.getBoundingClientRect();
  queue.scrollLeft += card.left - box.left - (box.width - card.width) / 2;
}
function sectionTitle(title, meta) {
  return '<div class="section-title"><h2>' + title + '</h2><span>' + meta + '</span></div>';
}
function revisions() {
  if (!selected.revisions) return "";
  return '<div class="revisions">' + selected.revisions.map((r, i) =>
    '<section class="revision ' + (i ? "current" : "old") + '"><div class="revision-top"><b>' + r.name + '</b>' + badge(r.label, i ? "current-tag" : "muted") + '</div>' +
    '<p>' + r.scope + '</p><div class="amount"><strong>' + r.amount + '</strong><span>' + r.hours + '</span></div></section>'
  ).join("") + '</div>';
}
function evidenceRow(symbol, label, title, source, freshness = "") {
  return '<li><span class="row-icon ' + symbol + '">' + icon(symbol) + '</span><div class="row-text"><b>' + title + '</b><small>' + source + '</small>' + (freshness ? '<small>' + freshness + '</small>' : "") + '</div>' +
    badge(label, ({Hold:"hold", Current:"current-tag", Missing:"missing-tag"})[label] || "muted") + '</li>';
}
// Record meaning is distinct from which revision happens to be current.
function sourceNoteRow(index, title = selected.notes[index][2]) {
  const holdsBilling = selected.notes[index][3] === "hold";
  const old = selected.revisions?.[0].lines.includes(index);
  return evidenceRow(holdsBilling ? "clock" : "file",
    holdsBilling ? "Hold" : old ? "Superseded" : "Current", title, noteRef(index),
    holdsBilling && old ? "Superseded revision" : "");
}
function evidence() {
  // Keep the selected revision evidence and surface every explicit billing hold.
  const indices = selected.notes.flatMap((note, i) =>
    !selected.revisions || i === 2 || i === 3 || note[3] === "hold" ? [i] : []);
  let rows = indices.map(i => sourceNoteRow(i)).join("");
  if (selected.excluded) rows += evidenceRow("exclude", "Excluded", "Wrong-ticket field note", excludedRef());
  rows += evidenceRow("missing", "Missing", selected.missing, "No matching source on " + selected.id);
  const entryCount = indices.length + Number(Boolean(selected.excluded)) + 1;
  return sectionTitle("Evidence review", entryCount + " entries") + '<ul class="evidence">' + rows + '</ul>';
}
function sourceNotes() {
  const excerpts = selected.notes.map((_, i) => sourceNoteRow(i)).join("");
  const e = selected.excluded;
  return sectionTitle("Source notes", "Synthetic excerpts") + '<ul class="evidence">' + excerpts +
    (e ? evidenceRow("exclude", "Excluded", e.text, excludedRef()) : "") +
    evidenceRow("missing", "Missing", selected.missing, "No matching source on " + selected.id) + '</ul>';
}
function question() {
  if (!selected.question) return "";
  return '<div class="question"><div class="question-head">' + icon("chat") + '<b>Directed question</b></div>' +
    '<p>' + selected.question + '</p><button id="copy">' + icon("copy") + 'Copy question</button><span id="feedback" role="status"></span></div>';
}
async function copyQuestion() {
  const feedback = byId("feedback");
  try {
    await navigator.clipboard.writeText(selected.question);
    feedback.textContent = "Question copied.";
  } catch {
    feedback.textContent = "Copy unavailable. Select the question to copy it manually.";
  }
}
function renderDossier() {
  const t = selected;
  const hold = t.state === "Hold";
  byId("workspace").setAttribute("aria-pressed", String(view === "workspace"));
  byId("sources").setAttribute("aria-pressed", String(view === "sources"));
  byId("dossier").innerHTML =
    '<div class="file-head"><span>' + icon("layers") + ' Ticket dossier</span><span class="mono">' + t.id + '</span></div>' +
    '<div class="paper-body"><div class="title-row"><h1 id="ticket-name" tabindex="-1">' + t.name + '</h1>' +
    badge(hold ? "Hold · Do not bill" : t.state === "Review" ? "Review required" : "Excluded · Do not bill", t.state.toLowerCase()) + '</div>' +
    '<div class="metadata"><span>Work order <b>' + t.wo + '</b></span><span>Technician <b>' + t.tech + '</b></span></div>' +
    '<p class="issue">' + t.issue + '</p>' +
    (view === "workspace" ? revisions() + evidence() + question() : sourceNotes()) + '</div>';
  byId("copy")?.addEventListener("click", copyQuestion);
}
byId("filters").addEventListener("click", event => {
  const f = event.target.closest("[data-filter]");
  if (!f) return;
  filter = f.dataset.filter;
  if (!visibleTickets().includes(selected)) selected = visibleTickets()[0];
  renderQueue();
  renderDossier();
  byId("filters").querySelector('[aria-pressed="true"]').focus();
});
byId("queue").addEventListener("click", event => {
  const button = event.target.closest("[data-ticket]");
  if (!button) return;
  selected = tickets.find(t => t.id === button.dataset.ticket);
  renderQueue();
  renderDossier();
  byId("ticket-name").focus();
});
for (const mode of ["workspace", "sources"]) {
  byId(mode).addEventListener("click", () => {
    view = mode;
    renderDossier();
    byId("ticket-name").focus();
  });
}
renderQueue();
renderDossier();
new ResizeObserver(revealSelectedTicket).observe(byId("queue"));
