/*
 * TL;DR: ShopClose HVAC Closeout Ledger interactive client logic.
 * Manages synthetic closeout queue state, optimistic Approve/Flag actions
 * with 5-second Undo restore, J/K/A/F/Esc keyboard navigation, URL query sync,
 * and live POST /review calls from the JSON slide-over drawer.
 */

(() => {
  "use strict";

  const UNDO_WINDOW_MS = 5000;

  // Synthetic demonstration work orders aligned to app/gatekeeper.py's Job schema
  // and deterministic omission rules (capacitor, contactor, refrigerant).
  const INITIAL_TICKETS = [
    {
      id: "#4819",
      slug: "4819",
      ticketCode: "#T-88210",
      customer: "Merrimack Cold Storage",
      serviceDate: "Oct 14",
      tech: "J. Vance",
      jobType: "Evaporator Service",
      summary: "Missing 2.5 lb R-410A",
      queueStatus: "pending", // pending | approved | exception
      ruleStamp: "FLAGGED",
      stampKind: "flagged", // flagged | variance | ready | approved
      stampDetail: "OMISSION FLAGGED \u2014 R-410A REFRIGERANT ABSENT FROM INVOICE",
      mobileStamp: "OMISSION FLAGGED",
      riskAmount: 187.5,
      billedTotal: 240.0,
      highlightPhrase: "EVACUATED CIRCUIT, CHARGED 2.5 LB R-410A REFRIGERANT.",
      notesParagraphs: [
        "08:15 ARRIVED ON SITE \u2014 ROOFTOP UNIT #3 COIL INSPECTION.",
        "CONFIRMED LOW SUCTION PRESSURE AND REFRIGERANT DEFICIT.",
        "EVACUATED CIRCUIT, CHARGED 2.5 LB R-410A REFRIGERANT.",
        "REPLACED 45/5 DUAL-RUN CAPACITOR.",
        "SYSTEM RUNNING AT 72 PSI SUCTION, 260 PSI LIQUID. LEAK TESTED CLEAR."
      ],
      invoiceLines: [
        { code: "01", desc: "Diagnostic & trip fee", qty: "1.0 hr", amount: 145.0 },
        { code: "02", desc: "Dual-run capacitor (45/5 MFD)", qty: "1.0 unit", amount: 95.0 }
      ],
      missingItems: [
        {
          desc: "R-410A Refrigerant (2.5 lb)",
          mobileDesc: "[MISSING] R-410A refrigerant charge (2.5 lb)",
          tag: "MISSING FROM INVOICE",
          amount: 187.5
        }
      ],
      invoiceNote: "Flagged: refrigerant evacuation & charge noted in field transcript but unbilled.",
      auditGateMessage:
        "Omission detected: Field notes record 2.5 lb R-410A charged, but no refrigerant line item appears on the invoice draft. Held for manual sign-off.",
      liveReview: null
    },
    {
      id: "#4818",
      slug: "4818",
      ticketCode: "#T-88209",
      customer: "Nashua Dental Suite",
      serviceDate: "Oct 14",
      tech: "M. Alvarez",
      jobType: "Heat Pump Service",
      summary: "Clean closeout",
      queueStatus: "pending",
      ruleStamp: "READY",
      stampKind: "ready",
      stampDetail: "NO RULE FLAGS \u2014 READY FOR OFFICE SIGN-OFF",
      mobileStamp: "READY",
      riskAmount: 0,
      billedTotal: 420.0,
      highlightPhrase: "",
      notesParagraphs: [
        "09:40 ARRIVED ON SITE \u2014 SUITE 2B HEAT PUMP SERVICE.",
        "REPLACED FAILED 2-POLE CONTACTOR AND TESTED CAPACITOR MICROFARADS (IN SPEC).",
        "VERIFIED HEATING CYCLE AND AIRFLOW ACROSS ALL REGISTERS."
      ],
      invoiceLines: [
        { code: "01", desc: "Diagnostic & trip fee", qty: "1.0 hr", amount: 145.0 },
        { code: "02", desc: "Contactor replacement (2-pole 40A)", qty: "1.0 unit", amount: 185.0 },
        { code: "03", desc: "Seasonal airflow & safety inspection", qty: "1.0 unit", amount: 90.0 }
      ],
      missingItems: [],
      invoiceNote: "No deterministic rule flags detected across field notes and draft lines.",
      auditGateMessage:
        "No rule flags detected: Completed contactor replacement matches draft invoice lines. Human sign-off still required before posting.",
      liveReview: null
    },
    {
      id: "#4817",
      slug: "4817",
      ticketCode: "#T-88204",
      customer: "Lowell Mill Loft",
      serviceDate: "Oct 14",
      tech: "D. Kowalski",
      jobType: "Condenser Repair",
      summary: "Unbilled 45/5 capacitor",
      queueStatus: "pending",
      ruleStamp: "VARIANCE",
      stampKind: "variance",
      stampDetail: "OMISSION FLAGGED \u2014 45/5 CAPACITOR ABSENT FROM INVOICE",
      mobileStamp: "OMISSION FLAGGED",
      riskAmount: 95.0,
      billedTotal: 215.0,
      highlightPhrase: "REPLACED SWOLLEN 45/5 MFD DUAL-RUN CAPACITOR ON CONDENSER #2.",
      notesParagraphs: [
        "11:10 ARRIVED ON SITE \u2014 CONDENSER #2 HARD START CALL.",
        "REPLACED SWOLLEN 45/5 MFD DUAL-RUN CAPACITOR ON CONDENSER #2.",
        "WASHED CONDENSER COILS AND CONFIRMED COMPRESSOR AMP DRAW NORMAL."
      ],
      invoiceLines: [
        { code: "01", desc: "Diagnostic & trip fee", qty: "1.0 hr", amount: 145.0 },
        { code: "02", desc: "Condenser coil chemical wash", qty: "1.0 unit", amount: 70.0 }
      ],
      missingItems: [
        {
          desc: "Dual-run capacitor (45/5 MFD)",
          mobileDesc: "[MISSING] 45/5 MFD dual-run capacitor",
          tag: "MISSING FROM INVOICE",
          amount: 95.0
        }
      ],
      invoiceNote: "Flagged: capacitor replacement noted in field transcript without a matching invoice line.",
      auditGateMessage:
        "Omission detected: Field notes confirm a 45/5 MFD capacitor replacement, but no capacitor line appears on the invoice draft. Held for manual sign-off.",
      liveReview: null
    },
    {
      id: "#4816",
      slug: "4816",
      ticketCode: "#T-88198",
      customer: "Hollis Town Hall",
      serviceDate: "Oct 13",
      tech: "J. Vance",
      jobType: "Seasonal Tune-Up",
      summary: "Verified tune-up",
      queueStatus: "pending",
      ruleStamp: "READY",
      stampKind: "ready",
      stampDetail: "NO RULE FLAGS \u2014 READY FOR OFFICE SIGN-OFF",
      mobileStamp: "READY",
      riskAmount: 0,
      billedTotal: 310.0,
      highlightPhrase: "",
      notesParagraphs: [
        "13:05 ARRIVED ON SITE \u2014 MAIN HALL RTU #1 SEASONAL TUNE-UP.",
        "INSPECTED DRIVE BELTS, CLEANED CONDENSER COILS, CHECKED PRESSURES.",
        "NO PARTS REPLACED. UNIT OPERATING WITHIN FACTORY SPEC."
      ],
      invoiceLines: [
        { code: "01", desc: "Commercial RTU preventive maintenance", qty: "1.0 visit", amount: 245.0 },
        { code: "02", desc: "Pleated MERV-11 filter set (20x25x2)", qty: "2.0 units", amount: 65.0 }
      ],
      missingItems: [],
      invoiceNote: "Routine maintenance visit verified with no unbilled parts or refrigerant.",
      auditGateMessage:
        "No rule flags detected: Inspection and filter replacement match draft invoice lines. Ready for manual office approval.",
      liveReview: null
    },
    {
      id: "#4815",
      slug: "4815",
      ticketCode: "#T-88191",
      customer: "Bedford Medical Plaza",
      serviceDate: "Oct 13",
      tech: "M. Alvarez",
      jobType: "Air Handler Service",
      summary: "Approved closeout",
      queueStatus: "approved",
      ruleStamp: "APPROVED",
      stampKind: "approved",
      stampDetail: "APPROVED FOR CLOSEOUT \u2014 MANUAL SIGN-OFF RECORDED",
      mobileStamp: "APPROVED",
      riskAmount: 0,
      billedTotal: 365.0,
      highlightPhrase: "",
      notesParagraphs: [
        "15:20 ARRIVED ON SITE \u2014 AHU #4 BLOWER RELAY DIAGNOSTIC.",
        "REPLACED CONTACTOR AND VERIFIED SUPPLY STATIC PRESSURE.",
        "OFFICE SIGN-OFF COMPLETED PRIOR TO BILLING EXPORT."
      ],
      invoiceLines: [
        { code: "01", desc: "Diagnostic & trip fee", qty: "1.0 hr", amount: 145.0 },
        { code: "02", desc: "Contactor replacement (3-pole 30A)", qty: "1.0 unit", amount: 220.0 }
      ],
      missingItems: [],
      invoiceNote: "Manually approved for closeout. Auto write-back remains disabled.",
      auditGateMessage:
        "Approved for closeout: Office reviewer confirmed all completed fieldwork matches the invoice draft.",
      liveReview: null
    }
  ];

  const state = {
    tickets: INITIAL_TICKETS.map((t) => structuredClone(t)),
    activeTab: "queue", // queue | flagged | approved
    selectedId: "#4819",
    drawerOpen: false,
    undoSnapshot: null,
    undoTimer: null
  };

  // DOM references
  const ticketListEl = document.getElementById("ticket-list");
  const queueHeadingEl = document.getElementById("queue-heading");
  const sheetContentEl = document.getElementById("sheet-content");
  const auditStatusEl = document.getElementById("audit-status-text");
  const btnFlag = document.getElementById("btn-flag");
  const btnJson = document.getElementById("btn-json");
  const btnApprove = document.getElementById("btn-approve");
  const mobilePrevBtn = document.getElementById("mobile-prev");
  const mobileNextBtn = document.getElementById("mobile-next");
  const mobilePagerLabel = document.getElementById("mobile-pager-label");

  const undoToastEl = document.getElementById("undo-toast");
  const undoToastText = document.getElementById("undo-toast-text");
  const undoToastBtn = document.getElementById("undo-toast-btn");
  const undoToastBar = document.getElementById("undo-toast-bar");

  const drawerBackdrop = document.getElementById("drawer-backdrop");
  const jsonDrawer = document.getElementById("json-drawer");
  const drawerCloseBtn = document.getElementById("drawer-close");
  const drawerResetBtn = document.getElementById("drawer-reset");
  const drawerSubmitBtn = document.getElementById("drawer-submit");
  const jsonTextarea = document.getElementById("json-payload-input");
  const drawerErrorEl = document.getElementById("drawer-error");
  const drawerMetaEl = document.getElementById("drawer-meta");
  const drawerStatusCodeEl = document.getElementById("drawer-status-code");
  const drawerResponseOutput = document.getElementById("drawer-response-output");

  function formatMoney(value) {
    return "$" + Number(value).toFixed(2);
  }

  function isTicketFlagged(ticket) {
    if (ticket.queueStatus === "approved") return false;
    return (
      ticket.queueStatus === "exception" ||
      ticket.stampKind === "flagged" ||
      ticket.stampKind === "variance"
    );
  }

  function getTicketsForTab(tab) {
    if (tab === "queue") {
      return state.tickets.filter((t) => t.queueStatus !== "approved");
    }
    if (tab === "flagged") {
      return state.tickets.filter((t) => isTicketFlagged(t));
    }
    return state.tickets.filter((t) => t.queueStatus === "approved");
  }

  function getSelectedTicket() {
    const visible = getTicketsForTab(state.activeTab);
    let found = visible.find((t) => t.id === state.selectedId);
    if (!found && visible.length > 0) {
      found = visible[0];
      state.selectedId = found.id;
    }
    return found || null;
  }

  // Keep shareable tab & ticket state in URL query parameters without breaking / routing.
  function syncUrlState(push = false) {
    const params = new URLSearchParams(window.location.search);
    params.set("tab", state.activeTab);
    if (state.selectedId) {
      params.set("job", state.selectedId.replace(/^#/, ""));
    } else {
      params.delete("job");
    }
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    if (push) {
      window.history.pushState({ tab: state.activeTab, selectedId: state.selectedId }, "", nextUrl);
    } else {
      window.history.replaceState({ tab: state.activeTab, selectedId: state.selectedId }, "", nextUrl);
    }
  }

  function hydrateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    if (tab === "queue" || tab === "flagged" || tab === "approved") {
      state.activeTab = tab;
    }
    const job = params.get("job");
    if (job) {
      const normalized = job.startsWith("#") ? job : `#${job}`;
      if (state.tickets.some((t) => t.id === normalized)) {
        state.selectedId = normalized;
      }
    }
  }

  // Safely render a paragraph with optional highlighted phrase using DOM nodes (no innerHTML).
  function appendHighlightedParagraph(container, text, phrase) {
    const p = document.createElement("p");
    p.className = "notes-para";
    if (phrase) {
      const idx = text.toLowerCase().indexOf(phrase.toLowerCase());
      if (idx !== -1) {
        if (idx > 0) {
          p.appendChild(document.createTextNode(text.slice(0, idx)));
        }
        const mark = document.createElement("span");
        mark.className = "evidence-highlight";
        mark.textContent = text.slice(idx, idx + phrase.length);
        p.appendChild(mark);
        if (idx + phrase.length < text.length) {
          p.appendChild(document.createTextNode(text.slice(idx + phrase.length)));
        }
        container.appendChild(p);
        return;
      }
    }
    p.textContent = text;
    container.appendChild(p);
  }

  function updateTabCounts() {
    const counts = {
      queue: getTicketsForTab("queue").length,
      flagged: getTicketsForTab("flagged").length,
      approved: getTicketsForTab("approved").length
    };
    document.querySelectorAll("[data-count]").forEach((el) => {
      const key = el.getAttribute("data-count");
      if (key && key in counts) {
        el.textContent = String(counts[key]);
      }
    });
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const isSelected = btn.getAttribute("data-tab") === state.activeTab;
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
    });

    if (state.activeTab === "queue") {
      queueHeadingEl.textContent = `DISPATCH QUEUE \u2014 ${counts.queue} PENDING REVIEW`;
    } else if (state.activeTab === "flagged") {
      queueHeadingEl.textContent = `FLAGGED EXCEPTIONS \u2014 ${counts.flagged} HELD`;
    } else {
      queueHeadingEl.textContent = `APPROVED LEDGER \u2014 ${counts.approved} SIGNED OFF`;
    }
  }

  function renderQueueList() {
    const visible = getTicketsForTab(state.activeTab);
    const active = getSelectedTicket();

    ticketListEl.textContent = "";

    if (visible.length === 0) {
      const empty = document.createElement("div");
      empty.className = "queue-empty";
      const msg = document.createElement("div");
      msg.textContent =
        state.activeTab === "queue"
          ? "All pending work orders have been triaged."
          : state.activeTab === "flagged"
            ? "No flagged exceptions remain."
            : "No approved closeouts recorded yet.";
      empty.appendChild(msg);

      if (state.activeTab !== "queue") {
        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "queue-empty-action";
        backBtn.textContent = "Return to Queue";
        backBtn.addEventListener("click", () => switchTab("queue"));
        empty.appendChild(backBtn);
      }
      ticketListEl.appendChild(empty);
      return;
    }

    visible.forEach((ticket) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "ticket-row";
      row.setAttribute("role", "option");
      row.setAttribute("data-ticket-id", ticket.id);
      const isSelected = active && active.id === ticket.id;
      row.setAttribute("aria-selected", isSelected ? "true" : "false");

      const left = document.createElement("span");
      left.className = "ticket-row-left";

      const idSpan = document.createElement("span");
      idSpan.className = "ticket-id";
      idSpan.textContent = ticket.id;

      const customerSpan = document.createElement("span");
      customerSpan.className = "ticket-customer";
      customerSpan.textContent = ticket.customer;

      const summarySpan = document.createElement("span");
      summarySpan.className = "ticket-summary";
      summarySpan.textContent = ticket.summary;

      left.append(idSpan, customerSpan, summarySpan);

      const right = document.createElement("span");
      right.className = "ticket-row-right";

      const amountSpan = document.createElement("span");
      amountSpan.className = "ticket-amount";
      amountSpan.textContent =
        ticket.riskAmount > 0 && ticket.queueStatus !== "approved"
          ? `${formatMoney(ticket.riskAmount)} risk`
          : formatMoney(ticket.billedTotal);

      const stampSpan = document.createElement("span");
      stampSpan.className = `ticket-stamp ticket-stamp--${ticket.stampKind}`;
      stampSpan.textContent = ticket.ruleStamp;

      right.append(amountSpan, stampSpan);
      row.append(left, right);

      row.addEventListener("click", () => {
        state.selectedId = ticket.id;
        syncUrlState(true);
        render();
      });

      ticketListEl.appendChild(row);
    });
  }

  function renderReconciliationSheet() {
    const visible = getTicketsForTab(state.activeTab);
    const ticket = getSelectedTicket();

    // Update mobile pager
    if (visible.length === 0 || !ticket) {
      mobilePagerLabel.textContent = "0/0";
      mobilePrevBtn.disabled = true;
      mobileNextBtn.disabled = true;
    } else {
      const idx = visible.findIndex((t) => t.id === ticket.id);
      mobilePagerLabel.textContent = `${idx + 1}/${visible.length}`;
      mobilePrevBtn.disabled = visible.length <= 1;
      mobileNextBtn.disabled = visible.length <= 1;
    }

    sheetContentEl.textContent = "";

    if (!ticket) {
      const empty = document.createElement("div");
      empty.className = "sheet-empty";
      const h2 = document.createElement("h2");
      h2.textContent =
        state.activeTab === "queue"
          ? "Closeout queue cleared"
          : state.activeTab === "flagged"
            ? "No flagged exceptions"
            : "No approved closeouts";
      const p = document.createElement("p");
      p.textContent =
        "Switch tabs to review approved records or test a custom Job payload against POST /review.";
      const action = document.createElement("button");
      action.type = "button";
      action.className = "btn btn-outline";
      action.textContent = "Open POST /review tester";
      action.addEventListener("click", () => openDrawer());
      empty.append(h2, p, action);
      sheetContentEl.appendChild(empty);

      btnApprove.disabled = true;
      btnFlag.disabled = true;
      auditStatusEl.textContent =
        "Audit status: Queue idle \u00b7 Auto write-back disabled";
      return;
    }

    btnApprove.disabled = ticket.queueStatus === "approved";
    btnFlag.disabled = ticket.queueStatus === "exception";

    const isRisk =
      ticket.queueStatus !== "approved" &&
      (ticket.stampKind === "flagged" ||
        ticket.stampKind === "variance" ||
        ticket.queueStatus === "exception");

    // 1. Sheet Header
    const header = document.createElement("header");
    header.className = "sheet-header";

    const titleRow = document.createElement("div");
    titleRow.className = "sheet-title-row";

    const h2 = document.createElement("h2");
    h2.className = "sheet-title";
    const idNode = document.createElement("span");
    idNode.className = "sheet-title-id";
    idNode.textContent = ticket.id;
    const dashNode = document.createElement("span");
    dashNode.className = "desktop-only-inline";
    dashNode.textContent = " \u2014 ";
    const spaceNode = document.createElement("span");
    spaceNode.className = "mobile-only-inline";
    spaceNode.textContent = "\u00a0";
    h2.append(idNode, dashNode, spaceNode, document.createTextNode(ticket.customer));

    const mobileStamp = document.createElement("span");
    mobileStamp.className =
      "mobile-stamp " +
      (isRisk
        ? "mobile-stamp--risk"
        : ticket.queueStatus === "approved"
          ? "mobile-stamp--approved"
          : "mobile-stamp--clean");
    mobileStamp.textContent = ticket.mobileStamp;

    titleRow.append(h2, mobileStamp);

    const meta = document.createElement("p");
    meta.className = "sheet-meta";
    const metaDesk = document.createElement("span");
    metaDesk.className = "desktop-only-inline";
    metaDesk.textContent =
      `Service Date: ${ticket.serviceDate} \u00b7 Tech: ${ticket.tech} \u00b7 Ticket ${ticket.ticketCode}`;
    const metaMob = document.createElement("span");
    metaMob.className = "mobile-only-inline";
    metaMob.textContent =
      `Tech: ${ticket.tech} \u00b7 ${ticket.serviceDate} \u00b7 ${ticket.jobType}`;
    meta.append(metaDesk, metaMob);

    const desktopStamp = document.createElement("div");
    desktopStamp.className =
      "desktop-stamp " +
      (isRisk
        ? "desktop-stamp--risk"
        : ticket.queueStatus === "approved"
          ? "desktop-stamp--approved"
          : "");
    desktopStamp.textContent = ticket.stampDetail;

    header.append(titleRow, meta, desktopStamp);

    // 2. Two-Column Comparison
    const grid = document.createElement("div");
    grid.className = "comparison-grid";

    // Left: Technician Field Notes
    const notesCol = document.createElement("div");
    notesCol.className = "comparison-col comparison-col--notes";

    const notesHeadingDesktop = document.createElement("h3");
    notesHeadingDesktop.className = "section-heading";
    notesHeadingDesktop.textContent = "TECHNICIAN FIELD NOTES";

    const notesHeadingMobile = document.createElement("h3");
    notesHeadingMobile.className = "section-heading-serif";
    notesHeadingMobile.textContent = "Technician Field Notes";

    const notesBox = document.createElement("div");
    notesBox.className = "notes-box";

    const notesKicker = document.createElement("span");
    notesKicker.className = "notes-kicker";
    notesKicker.textContent = "FIELD NOTES (TRANSCRIPT)";

    const notesLog = document.createElement("div");
    notesLog.className = "notes-log";
    ticket.notesParagraphs.forEach((para) => {
      appendHighlightedParagraph(notesLog, para, ticket.highlightPhrase);
    });

    notesBox.append(notesKicker, notesLog);
    notesCol.append(notesHeadingDesktop, notesHeadingMobile, notesBox);

    // Right: Invoice Draft Line Items
    const invoiceCol = document.createElement("div");
    invoiceCol.className = "comparison-col comparison-col--invoice";

    const invHeadingDesktop = document.createElement("h3");
    invHeadingDesktop.className = "section-heading";
    invHeadingDesktop.textContent = "INVOICE DRAFT LINE ITEMS";

    const invHeadingMobile = document.createElement("h3");
    invHeadingMobile.className = "section-heading-serif";
    invHeadingMobile.textContent = "Invoice Draft";

    const invKicker = document.createElement("span");
    invKicker.className = "invoice-kicker";
    invKicker.textContent = "INVOICE LINE ITEMS";

    const table = document.createElement("table");
    table.className = "invoice-table";
    const tbody = document.createElement("tbody");

    ticket.invoiceLines.forEach((line) => {
      const tr = document.createElement("tr");
      const tdIdx = document.createElement("td");
      tdIdx.className = "col-idx";
      tdIdx.textContent = line.code;

      const tdDesc = document.createElement("td");
      tdDesc.className = "col-desc";
      tdDesc.textContent = line.desc;

      const tdQty = document.createElement("td");
      tdQty.className = "col-qty";
      tdQty.textContent = line.qty;

      const tdAmt = document.createElement("td");
      tdAmt.className = "col-amt";
      tdAmt.textContent = formatMoney(line.amount);

      tr.append(tdIdx, tdDesc, tdQty, tdAmt);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    invoiceCol.append(invHeadingDesktop, invHeadingMobile, invKicker, table);

    // Dashed-border missing rows
    ticket.missingItems.forEach((miss) => {
      const row = document.createElement("div");
      row.className = "missing-row";

      const desc = document.createElement("span");
      desc.className = "missing-desc";
      const deskSpan = document.createElement("span");
      deskSpan.className = "desktop-only-inline";
      deskSpan.textContent = miss.desc;
      const mobSpan = document.createElement("span");
      mobSpan.className = "mobile-only-inline";
      mobSpan.textContent = miss.mobileDesc;
      desc.append(deskSpan, mobSpan);

      const tag = document.createElement("span");
      tag.className = "missing-tag";
      tag.textContent = miss.tag;

      const amt = document.createElement("span");
      amt.className = "missing-amount";
      const amtDesk = document.createElement("span");
      amtDesk.className = "desktop-only-inline";
      amtDesk.textContent =
        miss.amount > 0 ? `[+${formatMoney(miss.amount)} variance]` : "[review needed]";
      const amtMob = document.createElement("span");
      amtMob.className = "mobile-only-inline";
      amtMob.textContent = miss.amount > 0 ? `+${formatMoney(miss.amount)}` : "Check";
      amt.append(amtDesk, amtMob);

      row.append(desc, tag, amt);
      invoiceCol.appendChild(row);
    });

    // Totals row
    const totals = document.createElement("div");
    totals.className = "invoice-totals";

    const billedEl = document.createElement("span");
    billedEl.textContent = `Subtotal Billed: ${formatMoney(ticket.billedTotal)}`;
    totals.appendChild(billedEl);

    if (ticket.riskAmount > 0) {
      const correctedEl = document.createElement("span");
      correctedEl.textContent =
        `Potential Corrected Total: ${formatMoney(ticket.billedTotal + ticket.riskAmount)}`;
      totals.appendChild(correctedEl);
    } else {
      const cleanEl = document.createElement("span");
      cleanEl.textContent = `Verified Total: ${formatMoney(ticket.billedTotal)}`;
      totals.appendChild(cleanEl);
    }

    invoiceCol.appendChild(totals);

    if (ticket.invoiceNote) {
      const noteP = document.createElement("p");
      noteP.className = "invoice-note";
      noteP.textContent = ticket.invoiceNote;
      invoiceCol.appendChild(noteP);
    }

    // Automated Audit Gate (always visible on mobile; also shown on desktop after live POST /review)
    const gateSection = document.createElement("div");
    gateSection.className =
      "audit-gate-section" + (ticket.liveReview ? " is-visible" : "");

    const gateHeading = document.createElement("h3");
    gateHeading.className = "section-heading-serif";
    gateHeading.textContent = "Automated Audit Gate";

    const gateHeadingDesk = document.createElement("h3");
    gateHeadingDesk.className = "section-heading";
    gateHeadingDesk.textContent = "LIVE FASTAPI /REVIEW RESULT";

    const gateBox = document.createElement("div");
    gateBox.className = "audit-gate-box" + (isRisk ? " audit-gate-box--risk" : "");
    gateBox.textContent = ticket.auditGateMessage;

    if (ticket.liveReview) {
      const gateMeta = document.createElement("div");
      gateMeta.className = "audit-gate-meta";
      const omissions = ticket.liveReview.possible_omissions.length
        ? ticket.liveReview.possible_omissions.join(", ")
        : "none";
      gateMeta.textContent =
        `POST /review status: ${ticket.liveReview.status} \u00b7 possible_omissions: [${omissions}] \u00b7 requires_human_approval: ${ticket.liveReview.requires_human_approval}`;
      gateBox.appendChild(gateMeta);
    }

    const mobileJsonBtn = document.createElement("button");
    mobileJsonBtn.type = "button";
    mobileJsonBtn.className = "mobile-json-trigger";
    mobileJsonBtn.textContent = "Edit JSON / Test POST /review";
    mobileJsonBtn.addEventListener("click", () => openDrawer());

    gateSection.append(gateHeading, gateHeadingDesk, gateBox, mobileJsonBtn);
    invoiceCol.appendChild(gateSection);

    grid.append(notesCol, invoiceCol);
    sheetContentEl.append(header, grid);

    // Update sticky bottom status text
    if (ticket.queueStatus === "approved") {
      auditStatusEl.textContent =
        `Audit status: ${ticket.id} approved for closeout \u00b7 Auto write-back disabled`;
    } else if (ticket.queueStatus === "exception") {
      auditStatusEl.textContent =
        `Audit status: ${ticket.id} flagged as exception \u00b7 Auto write-back disabled`;
    } else {
      auditStatusEl.textContent =
        "Audit status: Hold for office sign-off \u00b7 Auto write-back disabled";
    }
  }

  function render() {
    updateTabCounts();
    renderQueueList();
    renderReconciliationSheet();
  }

  function switchTab(tab) {
    if (state.activeTab === tab) return;
    state.activeTab = tab;
    const visible = getTicketsForTab(tab);
    state.selectedId = visible.length > 0 ? visible[0].id : null;
    syncUrlState(true);
    render();
  }

  function navigateRelative(delta) {
    const visible = getTicketsForTab(state.activeTab);
    if (visible.length <= 1) return;
    const currentIdx = visible.findIndex((t) => t.id === state.selectedId);
    const base = currentIdx === -1 ? 0 : currentIdx;
    const nextIdx = (base + delta + visible.length) % visible.length;
    state.selectedId = visible[nextIdx].id;
    syncUrlState(false);
    render();
    const activeRow = ticketListEl.querySelector('[aria-selected="true"]');
    if (activeRow) {
      activeRow.scrollIntoView({ block: "nearest" });
    }
  }

  // Optimistic triage action with immediate queue advance + 5-second Undo toast.
  function applyDecision(decision) {
    const ticket = getSelectedTicket();
    if (!ticket) return;
    if (decision === "approve" && ticket.queueStatus === "approved") return;
    if (decision === "flag" && ticket.queueStatus === "exception") return;

    const visibleBefore = getTicketsForTab(state.activeTab);
    const idxBefore = visibleBefore.findIndex((t) => t.id === ticket.id);

    // Save exact reversible snapshot for Undo
    const snapshot = {
      ticketId: ticket.id,
      previousTab: state.activeTab,
      previousSelectedId: state.selectedId,
      previousTicketState: structuredClone(ticket)
    };

    if (decision === "approve") {
      ticket.queueStatus = "approved";
      ticket.ruleStamp = "APPROVED";
      ticket.stampKind = "approved";
      ticket.mobileStamp = "APPROVED";
      ticket.stampDetail = "APPROVED FOR CLOSEOUT \u2014 MANUAL SIGN-OFF RECORDED";
      ticket.summary = "Approved closeout";
      ticket.auditGateMessage =
        "Approved for closeout: Manual office sign-off recorded. Auto write-back remains disabled.";
    } else {
      ticket.queueStatus = "exception";
      ticket.ruleStamp = "FLAGGED";
      ticket.stampKind = "flagged";
      ticket.mobileStamp = "EXCEPTION FLAGGED";
      ticket.stampDetail = "EXCEPTION FLAGGED \u2014 HELD FOR DISPATCH FOLLOW-UP";
      if (!ticket.summary.toLowerCase().includes("missing") && !ticket.summary.toLowerCase().includes("unbilled")) {
        ticket.summary = "Exception held";
      }
      ticket.auditGateMessage =
        "Exception flagged by reviewer: Work order held for office dispatch follow-up. Auto write-back remains disabled.";
    }

    // Auto-advance to the next ticket in the current tab
    const visibleAfter = getTicketsForTab(state.activeTab);
    if (visibleAfter.length > 0) {
      if (decision === "approve") {
        const nextIdx = Math.min(idxBefore, visibleAfter.length - 1);
        state.selectedId = visibleAfter[Math.max(0, nextIdx)].id;
      } else {
        const currentStillHere = visibleAfter.findIndex((t) => t.id === ticket.id);
        if (visibleAfter.length > 1 && currentStillHere !== -1) {
          state.selectedId = visibleAfter[(currentStillHere + 1) % visibleAfter.length].id;
        } else {
          state.selectedId = visibleAfter[0].id;
        }
      }
    } else {
      state.selectedId = null;
    }

    syncUrlState(false);
    render();
    showUndoToast(
      decision === "approve"
        ? `${ticket.id} ${ticket.customer} approved`
        : `${ticket.id} ${ticket.customer} flagged as exception`,
      snapshot
    );
  }

  function showUndoToast(message, snapshot) {
    clearUndoTimer();
    state.undoSnapshot = snapshot;
    undoToastText.textContent = message;
    undoToastEl.hidden = false;

    // Restart drain bar animation cleanly
    undoToastBar.classList.remove("is-running");
    void undoToastBar.offsetWidth;
    undoToastBar.classList.add("is-running");

    state.undoTimer = window.setTimeout(() => {
      dismissUndoToast();
    }, UNDO_WINDOW_MS);
  }

  function clearUndoTimer() {
    if (state.undoTimer !== null) {
      window.clearTimeout(state.undoTimer);
      state.undoTimer = null;
    }
  }

  function dismissUndoToast() {
    clearUndoTimer();
    state.undoSnapshot = null;
    undoToastEl.hidden = true;
    undoToastBar.classList.remove("is-running");
  }

  function performUndo() {
    if (!state.undoSnapshot) return;
    const { ticketId, previousTab, previousSelectedId, previousTicketState } = state.undoSnapshot;
    const idx = state.tickets.findIndex((t) => t.id === ticketId);
    if (idx !== -1) {
      state.tickets[idx] = previousTicketState;
    }
    state.activeTab = previousTab;
    state.selectedId = previousSelectedId;
    dismissUndoToast();
    syncUrlState(false);
    render();
  }

  // Build Pydantic Job payload matching app/gatekeeper.py
  function buildJobPayload(ticket) {
    if (!ticket) {
      return {
        job_id: "#4819",
        technician_notes: "Replaced capacitor and added 2.5 lb R-410A refrigerant.",
        invoice_items: ["Diagnostic & trip fee", "Dual-run capacitor (45/5 MFD)"]
      };
    }
    return {
      job_id: ticket.id,
      technician_notes: ticket.notesParagraphs.join("\n\n"),
      invoice_items: ticket.invoiceLines.map((line) => line.desc)
    };
  }

  function populateDrawerForSelected() {
    const ticket = getSelectedTicket();
    jsonTextarea.value = JSON.stringify(buildJobPayload(ticket), null, 2);
    drawerErrorEl.hidden = true;
    drawerErrorEl.textContent = "";
    drawerMetaEl.textContent = ticket
      ? `Preloaded from ${ticket.id} (${ticket.customer})`
      : "Preloaded synthetic sample";
  }

  function openDrawer() {
    state.drawerOpen = true;
    populateDrawerForSelected();
    drawerBackdrop.hidden = false;
    jsonDrawer.hidden = false;
    jsonTextarea.focus();
  }

  function closeDrawer() {
    if (!state.drawerOpen) return;
    state.drawerOpen = false;
    drawerBackdrop.hidden = true;
    jsonDrawer.hidden = true;
    btnJson.focus();
  }

  // Find a short matching clause in technician_notes to highlight after a live POST /review.
  function findEvidencePhrase(notes, omissions) {
    if (!omissions || omissions.length === 0) return "";
    const termMap = {
      refrigerant: ["r-410a", "r410a", "r-454b", "r454b", "refrigerant"],
      capacitor: ["capacitor", "cap replacement"],
      contactor: ["contactor"]
    };
    const segments = notes
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const item of omissions) {
      const terms = termMap[item] || [item];
      for (const seg of segments) {
        const lower = seg.toLowerCase();
        if (terms.some((term) => lower.includes(term))) {
          return seg;
        }
      }
    }
    return "";
  }

  // Apply live FastAPI POST /review result back onto the active ticket sheet.
  function applyLiveReviewToTicket(payload, result) {
    const ticket = getSelectedTicket();
    if (!ticket) return;

    ticket.liveReview = result;
    ticket.notesParagraphs = String(payload.technician_notes || "")
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (ticket.notesParagraphs.length === 0) {
      ticket.notesParagraphs = [String(payload.technician_notes || "")];
    }

    const prevAmounts = new Map(ticket.invoiceLines.map((l) => [l.desc.toLowerCase(), l]));
    ticket.invoiceLines = (payload.invoice_items || []).map((desc, idx) => {
      const existing = prevAmounts.get(String(desc).toLowerCase());
      return {
        code: String(idx + 1).padStart(2, "0"),
        desc: String(desc),
        qty: existing ? existing.qty : "1.0 unit",
        amount: existing ? existing.amount : 0
      };
    });
    ticket.billedTotal = ticket.invoiceLines.reduce((sum, l) => sum + l.amount, 0);

    const omissions = Array.isArray(result.possible_omissions) ? result.possible_omissions : [];
    const qtyDiffs = Array.isArray(result.quantity_discrepancies) ? result.quantity_discrepancies : [];
    const needsVer = Array.isArray(result.needs_verification) ? result.needs_verification : [];

    ticket.highlightPhrase = findEvidencePhrase(
      String(payload.technician_notes || ""),
      omissions.length ? omissions : qtyDiffs.length || needsVer.length ? ["refrigerant"] : []
    );

    if (result.status === "review_needed") {
      const labels = [
        ...omissions.map((o) => o.toUpperCase()),
        ...qtyDiffs.map((d) => `${d.grade} QTY MISMATCH (${d.observed_lb} LB vs ${d.invoiced_lb} LB)`),
        ...needsVer.map((v) => `${v.item.toUpperCase()} VERIFICATION (${v.reason})`)
      ];
      ticket.queueStatus = "pending";
      ticket.ruleStamp = "FLAGGED";
      ticket.stampKind = "flagged";
      ticket.mobileStamp = "OMISSION FLAGGED";
      ticket.stampDetail = `REVIEW NEEDED \u2014 ${labels.join(" \u00b7 ")}`;
      ticket.summary = omissions.length
        ? `Possible omission: ${omissions.join(", ")}`
        : "Quantity / evidence check";

      const defaultPrices = { refrigerant: 187.5, capacitor: 95.0, contactor: 185.0 };
      ticket.missingItems = omissions.map((item) => ({
        desc: `Possible unbilled ${item}`,
        mobileDesc: `[MISSING] Possible unbilled ${item}`,
        tag: "MISSING FROM INVOICE",
        amount: defaultPrices[item] || 0
      }));
      ticket.riskAmount = ticket.missingItems.reduce((sum, m) => sum + m.amount, 0);
      ticket.auditGateMessage =
        `Live POST /review flagged review_needed (${labels.join("; ")}). Held for manual office sign-off.`;
    } else {
      ticket.queueStatus = "pending";
      ticket.ruleStamp = "READY";
      ticket.stampKind = "ready";
      ticket.mobileStamp = "READY";
      ticket.stampDetail = "NO RULE FLAGS \u2014 LIVE /REVIEW CLEAR";
      ticket.summary = "No rule flags";
      ticket.missingItems = [];
      ticket.riskAmount = 0;
      ticket.auditGateMessage =
        "Live POST /review returned no_rule_flags. Human approval still required before posting.";
    }

    render();
  }

  // Send live POST /review request to FastAPI backend.
  async function submitLiveReview() {
    drawerErrorEl.hidden = true;
    drawerErrorEl.textContent = "";

    let parsed;
    try {
      parsed = JSON.parse(jsonTextarea.value);
    } catch (err) {
      drawerErrorEl.textContent = `Invalid JSON syntax: ${err.message}`;
      drawerErrorEl.hidden = false;
      return;
    }

    drawerSubmitBtn.disabled = true;
    drawerMetaEl.textContent = "Calling POST /review\u2026";
    const t0 = performance.now();

    try {
      const response = await fetch("/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed)
      });
      const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
      const data = await response.json();

      drawerStatusCodeEl.textContent = `${response.status} ${response.statusText}`;
      drawerStatusCodeEl.className =
        "drawer-status-code " +
        (response.ok ? "drawer-status-code--ok" : "drawer-status-code--err");
      drawerResponseOutput.textContent = JSON.stringify(data, null, 2);
      drawerMetaEl.textContent = `Completed in ${elapsedMs} ms`;

      if (response.ok) {
        applyLiveReviewToTicket(parsed, data);
      } else {
        drawerErrorEl.textContent = `FastAPI returned HTTP ${response.status}. Inspect response below.`;
        drawerErrorEl.hidden = false;
      }
    } catch (err) {
      drawerStatusCodeEl.textContent = "NETWORK ERROR";
      drawerStatusCodeEl.className = "drawer-status-code drawer-status-code--err";
      drawerErrorEl.textContent = `Request failed: ${err.message}`;
      drawerErrorEl.hidden = false;
      drawerMetaEl.textContent = "Request failed";
    } finally {
      drawerSubmitBtn.disabled = false;
    }
  }

  // Wire UI event handlers
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-tab");
      if (tab) switchTab(tab);
    });
  });

  btnApprove.addEventListener("click", () => applyDecision("approve"));
  btnFlag.addEventListener("click", () => applyDecision("flag"));
  btnJson.addEventListener("click", () => openDrawer());
  mobilePrevBtn.addEventListener("click", () => navigateRelative(-1));
  mobileNextBtn.addEventListener("click", () => navigateRelative(1));

  undoToastBtn.addEventListener("click", () => performUndo());
  drawerCloseBtn.addEventListener("click", () => closeDrawer());
  drawerBackdrop.addEventListener("click", () => closeDrawer());
  drawerResetBtn.addEventListener("click", () => populateDrawerForSelected());
  drawerSubmitBtn.addEventListener("click", () => submitLiveReview());

  window.addEventListener("popstate", () => {
    hydrateFromUrl();
    render();
  });

  // Keyboard shortcuts: J/K navigate queue, A approve, F flag, Esc close JSON drawer.
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (state.drawerOpen) {
        event.preventDefault();
        closeDrawer();
      }
      return;
    }

    // Do not hijack keystrokes while typing in inputs or when drawer is open.
    const tag = document.activeElement ? document.activeElement.tagName : "";
    if (
      state.drawerOpen ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      tag === "TEXTAREA" ||
      tag === "INPUT" ||
      tag === "SELECT"
    ) {
      return;
    }

    const key = event.key.toLowerCase();
    if (key === "j") {
      event.preventDefault();
      navigateRelative(1);
    } else if (key === "k") {
      event.preventDefault();
      navigateRelative(-1);
    } else if (key === "a") {
      event.preventDefault();
      applyDecision("approve");
    } else if (key === "f") {
      event.preventDefault();
      applyDecision("flag");
    }
  });

  // Initial boot
  hydrateFromUrl();
  syncUrlState(false);
  render();
})();
