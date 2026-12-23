/*
 * TL;DR: ShopClose HVAC Closeout Ledger — Operate-mode interactive workbench logic.
 * Manages synthetic closeout queue state, inline omission staging (+ Add to Invoice),
 * dual-path approvals (Approve with Correction vs Approve As-Is / Waived Variance),
 * live Revenue Recovered header KPI, 5s Undo, Cmd+K search, J/K/Arrow/A/F/Esc shortcuts,
 * Manual Override modal, and slide-over Developer Inspector (POST /review & /review-packet).
 */

(() => {
  "use strict";

  const UNDO_WINDOW_MS = 5000;
  const SVG_NS = "http://www.w3.org/2000/svg";

  // Lucide inline icon path definitions (16px, 1.75px stroke)
  const ICONS = {
    alertTriangle: [
      { tag: "path", d: "M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" },
      { tag: "line", x1: "12", y1: "9", x2: "12", y2: "13" },
      { tag: "line", x1: "12", y1: "17", x2: "12.01", y2: "17" }
    ],
    checkCircle: [
      { tag: "path", d: "M22 11.08V12a10 10 0 1 1-5.93-9.14" },
      { tag: "polyline", points: "22 4 12 14.01 9 11.01" }
    ],
    shieldCheck: [
      { tag: "path", d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" },
      { tag: "path", d: "m9 12 2 2 4-4" }
    ],
    sparkles: [
      { tag: "path", d: "m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" }
    ],
    fileText: [
      { tag: "path", d: "M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" },
      { tag: "polyline", points: "14 2 14 8 20 8" },
      { tag: "line", x1: "16", y1: "13", x2: "8", y2: "13" },
      { tag: "line", x1: "16", y1: "17", x2: "8", y2: "17" }
    ],
    receipt: [
      { tag: "path", d: "M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" },
      { tag: "path", d: "M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" },
      { tag: "path", d: "M12 17.5v-11" }
    ],
    calendar: [
      { tag: "rect", width: "18", height: "18", x: "3", y: "4", rx: "2", ry: "2" },
      { tag: "line", x1: "16", y1: "2", x2: "16", y2: "6" },
      { tag: "line", x1: "8", y1: "2", x2: "8", y2: "6" },
      { tag: "line", x1: "3", y1: "10", x2: "21", y2: "10" }
    ],
    user: [
      { tag: "path", d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" },
      { tag: "circle", cx: "12", cy: "7", r: "4" }
    ],
    hash: [
      { tag: "line", x1: "4", y1: "9", x2: "20", y2: "9" },
      { tag: "line", x1: "4", y1: "15", x2: "20", y2: "15" },
      { tag: "line", x1: "10", y1: "3", x2: "8", y2: "21" },
      { tag: "line", x1: "16", y1: "3", x2: "14", y2: "21" }
    ],
    wrench: [
      { tag: "path", d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" }
    ],
    plus: [
      { tag: "line", x1: "12", y1: "5", x2: "12", y2: "19" },
      { tag: "line", x1: "5", y1: "12", x2: "19", y2: "12" }
    ],
    flag: [
      { tag: "path", d: "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" },
      { tag: "line", x1: "4", y1: "22", x2: "4", y2: "15" }
    ],
    check: [
      { tag: "polyline", points: "20 6 9 17 4 12" }
    ]
  };

  function createIcon(name, size = 16) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.75");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const shapes = ICONS[name] || [];
    shapes.forEach((shape) => {
      const el = document.createElementNS(SVG_NS, shape.tag);
      Object.entries(shape).forEach(([key, val]) => {
        if (key !== "tag") el.setAttribute(key, val);
      });
      svg.appendChild(el);
    });
    return svg;
  }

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
      equipment: "Rooftop Unit #3",
      jobType: "Evaporator Service",
      summary: "Missing 2.5 lb R-410A",
      queueStatus: "pending", // pending | approved | exception
      resolutionMode: null, // null | corrected | waived | clean | override
      recoveredAmount: 0,
      waivedNote: "",
      ruleStamp: "FLAGGED",
      stampKind: "flagged", // flagged | variance | ready | approved
      highlightPhrase: "EVACUATED CIRCUIT, CHARGED 2.5 LB R-410A REFRIGERANT.",
      billedPartsCount: 1,
      notesParagraphs: [
        "08:15 ARRIVED ON SITE \u2014 ROOFTOP UNIT #3 COIL INSPECTION.",
        "CONFIRMED LOW SUCTION PRESSURE AND REFRIGERANT DEFICIT.",
        "EVACUATED CIRCUIT, CHARGED 2.5 LB R-410A REFRIGERANT.",
        "REPLACED 45/5 DUAL-RUN CAPACITOR.",
        "SYSTEM RUNNING AT 72 PSI SUCTION, 260 PSI LIQUID. LEAK TESTED CLEAR."
      ],
      invoiceLines: [
        { code: "01", desc: "Diagnostic & trip fee", qty: "1.0 hr", unitPrice: 145.0, amount: 145.0 },
        { code: "02", desc: "Dual-run capacitor (45/5 MFD)", qty: "1.0 unit", unitPrice: 95.0, amount: 95.0 }
      ],
      missingItems: [
        {
          id: "miss-4819-r410a",
          desc: "R-410A Refrigerant 2.5 lb",
          qty: "2.5 lb",
          unitPrice: 75.0,
          amount: 187.5,
          tag: "MISSING FROM INVOICE",
          added: false
        }
      ],
      auditSummary:
        "Field notes record 2.5 lb R-410A refrigerant charged on Rooftop Unit #3, but no refrigerant line item appears on the draft invoice.",
      liveReview: null
    },
    {
      id: "#4818",
      slug: "4818",
      ticketCode: "#T-88209",
      customer: "Nashua Dental Suite",
      serviceDate: "Oct 14",
      tech: "M. Alvarez",
      equipment: "Suite 2B Heat Pump",
      jobType: "Heat Pump Service",
      summary: "Clean closeout",
      queueStatus: "pending",
      resolutionMode: null,
      recoveredAmount: 0,
      waivedNote: "",
      ruleStamp: "READY",
      stampKind: "ready",
      highlightPhrase: "",
      billedPartsCount: 1,
      notesParagraphs: [
        "09:40 ARRIVED ON SITE \u2014 SUITE 2B HEAT PUMP SERVICE.",
        "REPLACED FAILED 2-POLE CONTACTOR AND TESTED CAPACITOR MICROFARADS (IN SPEC).",
        "VERIFIED HEATING CYCLE AND AIRFLOW ACROSS ALL REGISTERS."
      ],
      invoiceLines: [
        { code: "01", desc: "Diagnostic & trip fee", qty: "1.0 hr", unitPrice: 145.0, amount: 145.0 },
        { code: "02", desc: "Contactor replacement (2-pole 40A)", qty: "1.0 unit", unitPrice: 185.0, amount: 185.0 },
        { code: "03", desc: "Seasonal airflow & safety inspection", qty: "1.0 visit", unitPrice: 90.0, amount: 90.0 }
      ],
      missingItems: [],
      auditSummary:
        "Completed 2-pole contactor replacement matches draft invoice lines. Tested capacitor stayed in spec.",
      liveReview: null
    },
    {
      id: "#4817",
      slug: "4817",
      ticketCode: "#T-88204",
      customer: "Lowell Mill Loft",
      serviceDate: "Oct 14",
      tech: "D. Kowalski",
      equipment: "Condenser #2",
      jobType: "Condenser Repair",
      summary: "Unbilled 45/5 capacitor",
      queueStatus: "pending",
      resolutionMode: null,
      recoveredAmount: 0,
      waivedNote: "",
      ruleStamp: "VARIANCE",
      stampKind: "variance",
      highlightPhrase: "REPLACED SWOLLEN 45/5 MFD DUAL-RUN CAPACITOR ON CONDENSER #2.",
      billedPartsCount: 0,
      notesParagraphs: [
        "11:10 ARRIVED ON SITE \u2014 CONDENSER #2 HARD START CALL.",
        "REPLACED SWOLLEN 45/5 MFD DUAL-RUN CAPACITOR ON CONDENSER #2.",
        "WASHED CONDENSER COILS AND CONFIRMED COMPRESSOR AMP DRAW NORMAL."
      ],
      invoiceLines: [
        { code: "01", desc: "Diagnostic & trip fee", qty: "1.0 hr", unitPrice: 145.0, amount: 145.0 },
        { code: "02", desc: "Condenser coil chemical wash", qty: "1.0 visit", unitPrice: 70.0, amount: 70.0 }
      ],
      missingItems: [
        {
          id: "miss-4817-cap",
          desc: "Dual-run capacitor (45/5 MFD)",
          qty: "1.0 unit",
          unitPrice: 95.0,
          amount: 95.0,
          tag: "MISSING FROM INVOICE",
          added: false
        }
      ],
      auditSummary:
        "Field transcript records a swollen 45/5 MFD dual-run capacitor replacement on Condenser #2 without a matching draft line item.",
      liveReview: null
    },
    {
      id: "#4816",
      slug: "4816",
      ticketCode: "#T-88198",
      customer: "Hollis Town Hall",
      serviceDate: "Oct 13",
      tech: "J. Vance",
      equipment: "Main Hall RTU #1",
      jobType: "Seasonal Tune-Up",
      summary: "Verified tune-up",
      queueStatus: "pending",
      resolutionMode: null,
      recoveredAmount: 0,
      waivedNote: "",
      ruleStamp: "READY",
      stampKind: "ready",
      highlightPhrase: "",
      billedPartsCount: 1,
      notesParagraphs: [
        "13:05 ARRIVED ON SITE \u2014 MAIN HALL RTU #1 SEASONAL TUNE-UP.",
        "INSPECTED DRIVE BELTS, CLEANED CONDENSER COILS, CHECKED PRESSURES.",
        "NO PARTS REPLACED. UNIT OPERATING WITHIN FACTORY SPEC."
      ],
      invoiceLines: [
        { code: "01", desc: "Commercial RTU preventive maintenance", qty: "1.0 visit", unitPrice: 245.0, amount: 245.0 },
        { code: "02", desc: "Pleated MERV-11 filter set (20x25x2)", qty: "2.0 units", unitPrice: 32.5, amount: 65.0 }
      ],
      missingItems: [],
      auditSummary:
        "Routine preventive maintenance and filter set verified with no unbilled components or refrigerant.",
      liveReview: null
    },
    {
      id: "#4815",
      slug: "4815",
      ticketCode: "#T-88191",
      customer: "Bedford Medical Plaza",
      serviceDate: "Oct 13",
      tech: "M. Alvarez",
      equipment: "AHU #4",
      jobType: "Air Handler Service",
      summary: "Approved · +$220.00 recovered",
      queueStatus: "approved",
      resolutionMode: "corrected",
      recoveredAmount: 220.0,
      waivedNote: "",
      ruleStamp: "APPROVED",
      stampKind: "approved",
      highlightPhrase: "REPLACED CONTACTOR AND VERIFIED SUPPLY STATIC PRESSURE.",
      billedPartsCount: 1,
      notesParagraphs: [
        "15:20 ARRIVED ON SITE \u2014 AHU #4 BLOWER RELAY DIAGNOSTIC.",
        "REPLACED CONTACTOR AND VERIFIED SUPPLY STATIC PRESSURE.",
        "OFFICE SIGN-OFF COMPLETED PRIOR TO BILLING EXPORT."
      ],
      invoiceLines: [
        { code: "01", desc: "Diagnostic & trip fee", qty: "1.0 hr", unitPrice: 145.0, amount: 145.0 },
        {
          code: "02",
          desc: "Contactor replacement (3-pole 30A)",
          qty: "1.0 unit",
          unitPrice: 220.0,
          amount: 220.0,
          recovered: true
        }
      ],
      missingItems: [],
      auditSummary:
        "Recovered 3-pole 30A contactor (+$220.00) added to invoice draft and signed off by office reviewer.",
      liveReview: null
    },
    {
      id: "#4814",
      slug: "4814",
      ticketCode: "#T-88186",
      customer: "Concord Civic Center",
      serviceDate: "Oct 12",
      tech: "D. Kowalski",
      equipment: "Chiller Aux RTU #2",
      jobType: "Warranty Callback",
      summary: "Approved · Variance waived",
      queueStatus: "approved",
      resolutionMode: "waived",
      recoveredAmount: 0,
      waivedNote: "Parts covered under active commercial warranty agreement; approved as-is.",
      ruleStamp: "APPROVED",
      stampKind: "approved",
      highlightPhrase: "REPLACED 35/5 CAPACITOR UNDER 12-MONTH PARTS WARRANTY.",
      billedPartsCount: 0,
      notesParagraphs: [
        "10:05 ARRIVED ON SITE \u2014 CHILLER AUX RTU #2 CALLBACK CHECK.",
        "REPLACED 35/5 CAPACITOR UNDER 12-MONTH PARTS WARRANTY.",
        "CONFIRMED NORMAL STARTUP AMPERAGE AND LOGGED WARRANTY TAG."
      ],
      invoiceLines: [
        { code: "01", desc: "Commercial callback diagnostic", qty: "1.0 hr", unitPrice: 145.0, amount: 145.0 }
      ],
      missingItems: [
        {
          id: "miss-4814-cap",
          desc: "Dual-run capacitor (35/5 MFD)",
          qty: "1.0 unit",
          unitPrice: 85.0,
          amount: 85.0,
          tag: "WAIVED",
          added: false
        }
      ],
      auditSummary:
        "Detected capacitor omission ($85.00) was waived by office reviewer under warranty coverage.",
      liveReview: null
    }
  ];

  const state = {
    tickets: INITIAL_TICKETS.map((t) => structuredClone(t)),
    activeTab: "queue", // queue | flagged | approved
    selectedId: "#4819",
    searchQuery: "",
    queueFilter: "all", // all | risk | ready
    drawerOpen: false,
    drawerEndpoint: "/review", // /review | /review-packet
    overrideOpen: false,
    undoSnapshot: null,
    undoTimer: null
  };

  // DOM references
  const ticketListEl = document.getElementById("ticket-list");
  const queueHeadingEl = document.getElementById("queue-heading");
  const sheetContentEl = document.getElementById("sheet-content");
  const kpiPillEl = document.getElementById("kpi-recovered-pill");
  const kpiValueEl = document.getElementById("kpi-recovered-value");

  const headerSearchEl = document.getElementById("header-search");
  const queueSearchEl = document.getElementById("queue-search");
  const btnDevJson = document.getElementById("btn-dev-json");

  const btnApprovePrimary = document.getElementById("btn-approve-primary");
  const btnApprovePrimaryLabel = document.getElementById("btn-approve-primary-label");
  const btnApproveAsIs = document.getElementById("btn-approve-asis");
  const btnApproveAsIsLabel = document.getElementById("btn-approve-asis-label");
  const btnFlagTech = document.getElementById("btn-flag-tech");
  const btnManualOverride = document.getElementById("btn-manual-override");

  const mobilePrevBtn = document.getElementById("mobile-prev");
  const mobileNextBtn = document.getElementById("mobile-next");
  const mobilePagerLabel = document.getElementById("mobile-pager-label");

  const undoToastEl = document.getElementById("undo-toast");
  const undoToastText = document.getElementById("undo-toast-text");
  const undoToastBtn = document.getElementById("undo-toast-btn");
  const undoToastBar = document.getElementById("undo-toast-bar");

  const overrideBackdrop = document.getElementById("override-backdrop");
  const overrideModal = document.getElementById("override-modal");
  const overrideCloseBtn = document.getElementById("override-close");
  const overrideCancelBtn = document.getElementById("override-cancel");
  const overrideForm = document.getElementById("override-form");
  const overrideReasonEl = document.getElementById("override-reason");
  const overrideSubtitleEl = document.getElementById("override-subtitle");

  const drawerBackdrop = document.getElementById("drawer-backdrop");
  const jsonDrawer = document.getElementById("json-drawer");
  const drawerCloseBtn = document.getElementById("drawer-close");
  const drawerResetBtn = document.getElementById("drawer-reset");
  const drawerSubmitBtn = document.getElementById("drawer-submit");
  const drawerSubmitLabel = document.getElementById("drawer-submit-label");
  const jsonTextarea = document.getElementById("json-payload-input");
  const drawerErrorEl = document.getElementById("drawer-error");
  const drawerMetaEl = document.getElementById("drawer-meta");
  const drawerStatusCodeEl = document.getElementById("drawer-status-code");
  const drawerResponseOutput = document.getElementById("drawer-response-output");

  function formatMoney(value) {
    return (
      "$" +
      Number(value || 0).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    );
  }

  function getBaseSubtotal(ticket) {
    return ticket.invoiceLines.reduce((sum, line) => sum + Number(line.amount || 0), 0);
  }

  function getStagedItems(ticket) {
    return (ticket.missingItems || []).filter((item) => item.added);
  }

  function getUnstagedItems(ticket) {
    return (ticket.missingItems || []).filter((item) => !item.added);
  }

  function getStagedTotal(ticket) {
    return getStagedItems(ticket).reduce((sum, item) => sum + Number(item.amount || 0), 0);
  }

  function getUnstagedTotal(ticket) {
    return getUnstagedItems(ticket).reduce((sum, item) => sum + Number(item.amount || 0), 0);
  }

  function getPotentialRecoveryTotal(ticket) {
    if (ticket.queueStatus === "approved") return 0;
    return (ticket.missingItems || []).reduce((sum, item) => sum + Number(item.amount || 0), 0);
  }

  function hasOpenVariance(ticket) {
    return ticket.queueStatus !== "approved" && (ticket.missingItems || []).length > 0;
  }

  function isTicketFlagged(ticket) {
    if (ticket.queueStatus === "approved") return false;
    return (
      ticket.queueStatus === "exception" ||
      ticket.stampKind === "flagged" ||
      ticket.stampKind === "variance" ||
      getUnstagedItems(ticket).length > 0
    );
  }

  function matchesSearch(ticket, query) {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      ticket.id,
      ticket.ticketCode,
      ticket.customer,
      ticket.tech,
      ticket.equipment,
      ticket.summary,
      ticket.jobType,
      ...(ticket.notesParagraphs || [])
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  }

  function getTabTicketsRaw(tab) {
    if (tab === "queue") {
      return state.tickets.filter((t) => t.queueStatus !== "approved");
    }
    if (tab === "flagged") {
      return state.tickets.filter((t) => isTicketFlagged(t));
    }
    return state.tickets.filter((t) => t.queueStatus === "approved");
  }

  function getVisibleTickets(tab = state.activeTab) {
    let list = getTabTicketsRaw(tab);
    if (state.queueFilter === "risk") {
      list = list.filter((t) => isTicketFlagged(t) || getPotentialRecoveryTotal(t) > 0);
    } else if (state.queueFilter === "ready") {
      list = list.filter((t) => !isTicketFlagged(t) && getPotentialRecoveryTotal(t) === 0);
    }
    if (state.searchQuery.trim()) {
      list = list.filter((t) => matchesSearch(t, state.searchQuery));
    }
    return list;
  }

  function getSelectedTicket() {
    const visible = getVisibleTickets(state.activeTab);
    let found = visible.find((t) => t.id === state.selectedId);
    if (!found && visible.length > 0) {
      found = visible[0];
      state.selectedId = found.id;
    }
    return found || null;
  }

  function computeTotalRecovered() {
    return state.tickets.reduce((sum, t) => sum + Number(t.recoveredAmount || 0), 0);
  }

  function updateRecoveredKpi(pulse = false) {
    const total = computeTotalRecovered();
    kpiValueEl.textContent = `+${formatMoney(total)}`;
    if (pulse) {
      kpiPillEl.classList.remove("is-pulsing");
      void kpiPillEl.offsetWidth;
      kpiPillEl.classList.add("is-pulsing");
      window.setTimeout(() => kpiPillEl.classList.remove("is-pulsing"), 700);
    }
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

  function updateTabCounts() {
    const counts = {
      queue: getTabTicketsRaw("queue").length,
      flagged: getTabTicketsRaw("flagged").length,
      approved: getTabTicketsRaw("approved").length
    };

    document.querySelectorAll("[data-count]").forEach((el) => {
      const key = el.getAttribute("data-count");
      if (key && key in counts) {
        el.textContent = String(counts[key]);
      }
    });

    document.querySelectorAll(".pill-tab").forEach((btn) => {
      const isSelected = btn.getAttribute("data-tab") === state.activeTab;
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
    });

    document.querySelectorAll(".filter-chip").forEach((chip) => {
      const isActive = chip.getAttribute("data-filter") === state.queueFilter;
      chip.classList.toggle("is-active", isActive);
      chip.setAttribute("aria-pressed", isActive ? "true" : "false");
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
    const visible = getVisibleTickets(state.activeTab);
    const active = getSelectedTicket();

    ticketListEl.textContent = "";

    if (visible.length === 0) {
      const empty = document.createElement("div");
      empty.className = "queue-empty";
      const msg = document.createElement("div");
      if (state.searchQuery.trim() || state.queueFilter !== "all") {
        msg.textContent = "No work orders match the current filter.";
      } else if (state.activeTab === "queue") {
        msg.textContent = "All pending work orders have been triaged.";
      } else if (state.activeTab === "flagged") {
        msg.textContent = "No flagged exceptions remain.";
      } else {
        msg.textContent = "No approved closeouts recorded yet.";
      }
      empty.appendChild(msg);

      if (state.searchQuery.trim() || state.queueFilter !== "all") {
        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "btn btn-outline btn-sm";
        clearBtn.textContent = "Reset filters";
        clearBtn.addEventListener("click", () => {
          state.searchQuery = "";
          state.queueFilter = "all";
          headerSearchEl.value = "";
          queueSearchEl.value = "";
          render();
        });
        empty.appendChild(clearBtn);
      } else if (state.activeTab !== "queue") {
        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "btn btn-outline btn-sm";
        backBtn.textContent = "Return to Queue";
        backBtn.addEventListener("click", () => switchTab("queue"));
        empty.appendChild(backBtn);
      }

      ticketListEl.appendChild(empty);
      return;
    }

    visible.forEach((ticket) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "ticket-card";
      card.setAttribute("role", "option");
      card.setAttribute("data-ticket-id", ticket.id);
      const isSelected = Boolean(active && active.id === ticket.id);
      card.setAttribute("aria-selected", isSelected ? "true" : "false");

      const top = document.createElement("div");
      top.className = "ticket-card-top";

      const titleGroup = document.createElement("div");
      titleGroup.className = "ticket-title-group";

      const idSpan = document.createElement("span");
      idSpan.className = "ticket-id";
      idSpan.textContent = ticket.id;

      const customerSpan = document.createElement("span");
      customerSpan.className = "ticket-customer";
      customerSpan.textContent = ticket.customer;

      titleGroup.append(idSpan, customerSpan);

      const stagedCount = getStagedItems(ticket).length;
      const unstagedCount = getUnstagedItems(ticket).length;
      const badge = document.createElement("span");
      if (ticket.queueStatus !== "approved" && stagedCount > 0 && unstagedCount === 0) {
        badge.className = "status-badge status-badge--staged";
        badge.textContent = "STAGED";
      } else {
        badge.className = `status-badge status-badge--${ticket.stampKind}`;
        badge.textContent = ticket.ruleStamp;
      }

      top.append(titleGroup, badge);

      const subtitle = document.createElement("div");
      subtitle.className = "ticket-subtitle";
      if (ticket.queueStatus !== "approved" && stagedCount > 0 && unstagedCount === 0) {
        subtitle.textContent = `Correction staged (+${formatMoney(getStagedTotal(ticket))})`;
      } else {
        subtitle.textContent = ticket.summary;
      }

      const bottom = document.createElement("div");
      bottom.className = "ticket-card-bottom";

      const techSpan = document.createElement("span");
      techSpan.className = "ticket-tech";
      techSpan.textContent = `${ticket.tech} \u00b7 ${ticket.serviceDate}`;

      const metric = document.createElement("span");
      const openRecovery = getPotentialRecoveryTotal(ticket);
      if (ticket.queueStatus === "approved" && ticket.recoveredAmount > 0) {
        metric.className = "ticket-metric ticket-metric--recovered";
        metric.textContent = `+${formatMoney(ticket.recoveredAmount)} rec.`;
      } else if (openRecovery > 0) {
        metric.className = "ticket-metric ticket-metric--risk";
        metric.textContent = `+${formatMoney(openRecovery)} risk`;
      } else {
        metric.className = "ticket-metric";
        metric.textContent = formatMoney(getBaseSubtotal(ticket));
      }

      bottom.append(techSpan, metric);
      card.append(top, subtitle, bottom);

      card.addEventListener("click", () => {
        state.selectedId = ticket.id;
        syncUrlState(true);
        render();
      });

      ticketListEl.appendChild(card);
    });
  }

  function stageOmission(ticket, omissionId = null) {
    if (!ticket || ticket.queueStatus === "approved") return;
    let changed = false;
    (ticket.missingItems || []).forEach((item) => {
      if ((omissionId === null || item.id === omissionId) && !item.added) {
        item.added = true;
        changed = true;
      }
    });
    if (changed) {
      render();
    }
  }

  function unstageOmission(ticket, omissionId = null) {
    if (!ticket || ticket.queueStatus === "approved") return;
    let changed = false;
    (ticket.missingItems || []).forEach((item) => {
      if ((omissionId === null || item.id === omissionId) && item.added) {
        item.added = false;
        changed = true;
      }
    });
    if (changed) {
      render();
    }
  }

  function buildAuditBanner(ticket) {
    const banner = document.createElement("section");
    const unstaged = getUnstagedItems(ticket);
    const staged = getStagedItems(ticket);
    const unstagedTotal = getUnstagedTotal(ticket);
    const stagedTotal = getStagedTotal(ticket);

    const main = document.createElement("div");
    main.className = "audit-banner-main";

    const iconWrap = document.createElement("span");
    iconWrap.className = "audit-banner-icon";

    const copy = document.createElement("div");
    copy.className = "audit-banner-copy";

    const title = document.createElement("div");
    title.className = "audit-banner-title";

    const desc = document.createElement("div");
    desc.className = "audit-banner-desc";

    const actions = document.createElement("div");
    actions.className = "audit-banner-actions";

    if (ticket.queueStatus === "approved") {
      if (ticket.resolutionMode === "waived" || ticket.resolutionMode === "override") {
        banner.className = "audit-banner audit-banner--waived";
        iconWrap.appendChild(createIcon("shieldCheck", 16));
        title.textContent =
          ticket.resolutionMode === "override"
            ? "Manual Override Recorded \u2014 Signed Off"
            : "Variance Waived / Signed Off";
        desc.textContent =
          ticket.waivedNote ||
          "Office reviewer signed off on this invoice as-is. Detected variance was waived; auto write-back remains disabled.";
      } else if (ticket.resolutionMode === "corrected" && ticket.recoveredAmount > 0) {
        banner.className = "audit-banner audit-banner--emerald";
        iconWrap.appendChild(createIcon("checkCircle", 16));
        title.textContent = `Approved with Correction (+${formatMoney(ticket.recoveredAmount)} Recovered)`;
        desc.textContent =
          "Verified omission added to closeout ledger and signed off by office reviewer. Auto write-back remains disabled.";
      } else {
        banner.className = "audit-banner audit-banner--emerald";
        iconWrap.appendChild(createIcon("checkCircle", 16));
        title.textContent = "Approved for Closeout";
        desc.textContent =
          "Office reviewer verified completed fieldwork against invoice draft lines. Auto write-back remains disabled.";
      }
    } else if (ticket.queueStatus === "exception") {
      banner.className = "audit-banner audit-banner--rose";
      iconWrap.appendChild(createIcon("flag", 16));
      title.textContent = "Held for Tech Follow-Up";
      desc.textContent =
        "Flagged for technician confirmation prior to billing. You may still stage a proposed line or sign off once resolved.";
      if (unstaged.length > 0) {
        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "btn btn-amber btn-sm";
        addBtn.textContent = `Add to Invoice (+${formatMoney(unstagedTotal)})`;
        addBtn.addEventListener("click", () => stageOmission(ticket));
        actions.appendChild(addBtn);
      }
    } else if (unstaged.length > 0) {
      banner.className = "audit-banner audit-banner--amber";
      iconWrap.appendChild(createIcon("sparkles", 16));
      title.textContent = `AI Audit: Unbilled Material Detected (+${formatMoney(unstagedTotal)})`;
      desc.textContent = ticket.auditSummary;

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn btn-amber btn-sm";
      addBtn.append(
        createIcon("plus", 14),
        document.createTextNode(`Add to Invoice (+${formatMoney(unstagedTotal)})`)
      );
      addBtn.addEventListener("click", () => stageOmission(ticket));

      const ignoreBtn = document.createElement("button");
      ignoreBtn.type = "button";
      ignoreBtn.className = "btn btn-outline btn-sm";
      ignoreBtn.textContent = "Ignore & Sign Off";
      ignoreBtn.addEventListener("click", () => applyDecision("approve-asis"));

      actions.append(addBtn, ignoreBtn);
    } else if (staged.length > 0) {
      banner.className = "audit-banner audit-banner--cobalt";
      iconWrap.appendChild(createIcon("checkCircle", 16));
      title.textContent = `Proposed Correction Staged (+${formatMoney(stagedTotal)})`;
      desc.textContent =
        "Omission added to the draft invoice below. Confirm with Approve with Correction to lock in recovery (auto write-back disabled).";

      const revertBtn = document.createElement("button");
      revertBtn.type = "button";
      revertBtn.className = "btn btn-outline btn-sm";
      revertBtn.textContent = "Revert Draft";
      revertBtn.addEventListener("click", () => unstageOmission(ticket));

      actions.appendChild(revertBtn);
    } else {
      banner.className = "audit-banner audit-banner--emerald";
      iconWrap.appendChild(createIcon("checkCircle", 16));
      title.textContent = "AI Audit Clear \u2014 No Rule Flags Detected";
      desc.textContent =
        `${ticket.auditSummary} Human office sign-off is still required before billing export.`;
    }

    copy.append(title, desc);
    main.append(iconWrap, copy);
    banner.appendChild(main);
    if (actions.childNodes.length > 0) {
      banner.appendChild(actions);
    }
    return banner;
  }

  function renderNotesCard(ticket) {
    const card = document.createElement("section");
    card.className = "evidence-card";
    card.setAttribute("aria-label", "Technician field notes");

    const header = document.createElement("div");
    header.className = "card-header";

    const titleGroup = document.createElement("div");
    titleGroup.className = "card-title-group";
    titleGroup.appendChild(createIcon("fileText", 15));

    const h3 = document.createElement("h3");
    h3.className = "card-title";
    h3.textContent = "TECHNICIAN FIELD NOTES";
    titleGroup.appendChild(h3);

    const badge = document.createElement("span");
    badge.className = "line-count-badge";
    badge.textContent = `${ticket.notesParagraphs.length} entries`;

    header.append(titleGroup, badge);

    const body = document.createElement("div");
    body.className = "card-body";

    const log = document.createElement("div");
    log.className = "notes-log";

    const unstagedCount = getUnstagedItems(ticket).length;
    const stagedCount = getStagedItems(ticket).length;
    const isWaived =
      ticket.queueStatus === "approved" &&
      (ticket.resolutionMode === "waived" || ticket.resolutionMode === "override");

    const phraseLower = (ticket.highlightPhrase || "").toLowerCase();

    ticket.notesParagraphs.forEach((line) => {
      const entry = document.createElement("div");
      const isMatch = Boolean(phraseLower && line.toLowerCase().includes(phraseLower));

      if (isMatch && ticket.queueStatus !== "approved" && unstagedCount > 0) {
        entry.className = "notes-entry notes-entry--flagged";
        const tag = document.createElement("span");
        tag.className = "inline-evidence-tag inline-evidence-tag--amber";
        tag.append(createIcon("alertTriangle", 12), document.createTextNode("Unbilled Material detected"));
        entry.appendChild(tag);
      } else if (isMatch && (stagedCount > 0 || ticket.resolutionMode === "corrected")) {
        entry.className = "notes-entry notes-entry--staged";
        const tag = document.createElement("span");
        tag.className = "inline-evidence-tag inline-evidence-tag--cobalt";
        tag.append(
          createIcon("check", 12),
          document.createTextNode(
            ticket.resolutionMode === "corrected" ? "Recovered on Invoice" : "Staged to Draft Invoice"
          )
        );
        entry.appendChild(tag);
      } else if (isMatch && isWaived) {
        entry.className = "notes-entry notes-entry--waived";
        const tag = document.createElement("span");
        tag.className = "inline-evidence-tag inline-evidence-tag--slate";
        tag.append(createIcon("shieldCheck", 12), document.createTextNode("Variance Waived"));
        entry.appendChild(tag);
      } else {
        entry.className = "notes-entry";
      }

      const p = document.createElement("p");
      p.className = "notes-line";
      p.textContent = line;
      entry.appendChild(p);
      log.appendChild(entry);
    });

    // Bottom parts-reconciliation summary pill
    const pill = document.createElement("div");
    const billedParts = Number(ticket.billedPartsCount || 0) + stagedCount;
    if (ticket.queueStatus === "approved" && isWaived) {
      pill.className = "notes-summary-pill";
      pill.append(
        createIcon("shieldCheck", 14),
        document.createTextNode("Signed off as-is \u00b7 variance waived by office")
      );
    } else if (ticket.queueStatus !== "approved" && unstagedCount > 0) {
      pill.className = "notes-summary-pill notes-summary-pill--warn";
      const billedLabel = billedParts === 1 ? "1 part billed" : `${billedParts} parts billed`;
      const missLabel = unstagedCount === 1 ? "1 part missing" : `${unstagedCount} parts missing`;
      pill.append(createIcon("check", 14), document.createTextNode(`${billedLabel}, ${missLabel}`));
    } else if (stagedCount > 0) {
      pill.className = "notes-summary-pill notes-summary-pill--ok";
      const billedLabel = billedParts === 1 ? "1 part billed" : `${billedParts} parts billed`;
      pill.append(
        createIcon("check", 14),
        document.createTextNode(`${billedLabel}, 0 missing (${stagedCount} staged)`)
      );
    } else {
      pill.className = "notes-summary-pill notes-summary-pill--ok";
      pill.append(
        createIcon("check", 14),
        document.createTextNode("All observed fieldwork accounted for on draft")
      );
    }

    body.append(log, pill);
    card.append(header, body);
    return card;
  }

  function renderInvoiceCard(ticket) {
    const card = document.createElement("section");
    card.className = "evidence-card";
    card.setAttribute("aria-label", "Invoice draft line items");

    const stagedItems = getStagedItems(ticket);
    const unstagedItems = getUnstagedItems(ticket);
    const baseSubtotal = getBaseSubtotal(ticket);
    const stagedTotal = getStagedTotal(ticket);
    const unstagedTotal = getUnstagedTotal(ticket);
    const isWaived =
      ticket.queueStatus === "approved" &&
      (ticket.resolutionMode === "waived" || ticket.resolutionMode === "override");

    const header = document.createElement("div");
    header.className = "card-header";

    const titleGroup = document.createElement("div");
    titleGroup.className = "card-title-group";
    titleGroup.appendChild(createIcon("receipt", 15));

    const h3 = document.createElement("h3");
    h3.className = "card-title";
    h3.textContent = "INVOICE DRAFT LINE ITEMS";
    titleGroup.appendChild(h3);

    const lineCount = ticket.invoiceLines.length + stagedItems.length;
    const badge = document.createElement("span");
    badge.className = "line-count-badge";
    badge.textContent = `${lineCount} ${lineCount === 1 ? "line" : "lines"}`;

    header.append(titleGroup, badge);

    const body = document.createElement("div");
    body.className = "card-body";

    const tableWrap = document.createElement("div");
    tableWrap.className = "invoice-table-wrap";

    const table = document.createElement("table");
    table.className = "invoice-table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    [
      { text: "Code", cls: "" },
      { text: "Description", cls: "" },
      { text: "Qty/Unit", cls: "num" },
      { text: "Unit Price", cls: "num" },
      { text: "Total", cls: "num" }
    ].forEach((col) => {
      const th = document.createElement("th");
      th.scope = "col";
      if (col.cls) th.className = col.cls;
      th.textContent = col.text;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);

    const tbody = document.createElement("tbody");

    ticket.invoiceLines.forEach((line) => {
      const tr = document.createElement("tr");

      const tdCode = document.createElement("td");
      tdCode.className = "col-code";
      tdCode.textContent = line.code;

      const tdDesc = document.createElement("td");
      tdDesc.className = "col-desc";
      tdDesc.appendChild(document.createTextNode(line.desc));
      if (line.recovered) {
        const meta = document.createElement("div");
        meta.className = "proposed-line-meta";
        const chip = document.createElement("span");
        chip.className = "proposed-chip proposed-chip--recovered";
        chip.textContent = "RECOVERED";
        meta.appendChild(chip);
        tdDesc.appendChild(meta);
      }

      const tdQty = document.createElement("td");
      tdQty.className = "col-qty num";
      tdQty.textContent = line.qty;

      const tdUnit = document.createElement("td");
      tdUnit.className = "col-unit num";
      tdUnit.textContent = formatMoney(line.unitPrice ?? line.amount);

      const tdTotal = document.createElement("td");
      tdTotal.className = "col-total num";
      tdTotal.textContent = formatMoney(line.amount);

      tr.append(tdCode, tdDesc, tdQty, tdUnit, tdTotal);
      tbody.appendChild(tr);
    });

    // Render staged additions cleanly inside the invoice table
    stagedItems.forEach((item, idx) => {
      const tr = document.createElement("tr");
      tr.className = "invoice-row--proposed";

      const codeNum = String(ticket.invoiceLines.length + idx + 1).padStart(2, "0");
      const tdCode = document.createElement("td");
      tdCode.className = "col-code";
      tdCode.textContent = `+${codeNum}`;

      const tdDesc = document.createElement("td");
      tdDesc.className = "col-desc";
      tdDesc.appendChild(document.createTextNode(item.desc));

      const meta = document.createElement("div");
      meta.className = "proposed-line-meta";
      const chip = document.createElement("span");
      chip.className = "proposed-chip";
      chip.textContent = "PROPOSED ADDITION";
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "line-remove-btn";
      removeBtn.textContent = "Remove";
      removeBtn.addEventListener("click", () => unstageOmission(ticket, item.id));
      meta.append(chip, removeBtn);
      tdDesc.appendChild(meta);

      const tdQty = document.createElement("td");
      tdQty.className = "col-qty num";
      tdQty.textContent = item.qty || "1.0 unit";

      const tdUnit = document.createElement("td");
      tdUnit.className = "col-unit num";
      tdUnit.textContent = formatMoney(item.unitPrice ?? item.amount);

      const tdTotal = document.createElement("td");
      tdTotal.className = "col-total num";
      tdTotal.textContent = formatMoney(item.amount);

      tr.append(tdCode, tdDesc, tdQty, tdUnit, tdTotal);
      tbody.appendChild(tr);
    });

    table.append(thead, tbody);
    tableWrap.appendChild(table);
    body.appendChild(tableWrap);

    // Soft rose dashed omission card ONLY when ticket is NOT approved/waived and has unstaged items
    if (ticket.queueStatus !== "approved" && unstagedItems.length > 0) {
      unstagedItems.forEach((miss) => {
        const box = document.createElement("div");
        box.className = "omission-card";

        const top = document.createElement("div");
        top.className = "omission-card-top";

        const titleWrap = document.createElement("div");
        titleWrap.className = "omission-title-wrap";

        const kicker = document.createElement("span");
        kicker.className = "omission-kicker";
        kicker.textContent = "Detected Omission";

        const name = document.createElement("span");
        name.className = "omission-name";
        name.textContent = miss.desc;

        titleWrap.append(kicker, name);

        const tag = document.createElement("span");
        tag.className = "status-badge status-badge--flagged";
        tag.textContent = miss.tag || "MISSING FROM INVOICE";

        top.append(titleWrap, tag);

        const bottom = document.createElement("div");
        bottom.className = "omission-card-bottom";

        const amt = document.createElement("span");
        amt.className = "omission-amount";
        amt.textContent =
          miss.amount > 0
            ? `Potential +${formatMoney(miss.amount)} variance`
            : "Review needed \u00b7 pricing unverified";

        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "btn btn-rose-soft btn-sm";
        addBtn.append(
          createIcon("plus", 14),
          document.createTextNode(
            miss.amount > 0 ? `Add to Invoice (${formatMoney(miss.amount)})` : "Add to Invoice"
          )
        );
        addBtn.addEventListener("click", () => stageOmission(ticket, miss.id));

        bottom.append(amt, addBtn);
        box.append(top, bottom);
        body.appendChild(box);
      });
    } else if (isWaived && (ticket.missingItems || []).length > 0) {
      // Calm waived callout on already-approved tickets (no active red error box)
      const waivedBox = document.createElement("div");
      waivedBox.className = "waived-card";

      const copy = document.createElement("div");
      copy.className = "waived-copy";

      const waivedTitle = document.createElement("span");
      waivedTitle.className = "waived-title";
      const waivedNames = ticket.missingItems.map((m) => m.desc).join(", ");
      waivedTitle.textContent = `Variance Waived: ${waivedNames}`;

      const waivedSub = document.createElement("span");
      waivedSub.className = "waived-note";
      waivedSub.textContent = ticket.waivedNote || "Signed off as-is by office reviewer.";

      copy.append(waivedTitle, waivedSub);

      const badgeWaived = document.createElement("span");
      badgeWaived.className = "status-badge status-badge--approved";
      badgeWaived.textContent = "WAIVED";

      waivedBox.append(copy, badgeWaived);
      body.appendChild(waivedBox);
    }

    // Right-aligned Financial Summary Stack
    const summary = document.createElement("div");
    summary.className = "financial-summary";

    const addSummaryRow = (label, value, extraClass = "") => {
      const row = document.createElement("div");
      row.className = `summary-row${extraClass ? ` ${extraClass}` : ""}`;
      const l = document.createElement("span");
      l.className = "summary-label";
      l.textContent = label;
      const v = document.createElement("span");
      v.className = "summary-val";
      v.textContent = value;
      row.append(l, v);
      summary.appendChild(row);
    };

    const recoveryDelta = stagedTotal + unstagedTotal;
    if (ticket.queueStatus !== "approved" && recoveryDelta > 0) {
      addSummaryRow("Subtotal Billed", formatMoney(baseSubtotal));
      addSummaryRow(
        stagedTotal > 0 && unstagedTotal === 0
          ? "Proposed Addition (Staged)"
          : "Potential Revenue Recovery",
        `+${formatMoney(recoveryDelta)}`,
        "summary-row--recovery"
      );
      const divider = document.createElement("div");
      divider.className = "summary-divider";
      summary.appendChild(divider);
      addSummaryRow("Corrected Total", formatMoney(baseSubtotal + recoveryDelta), "summary-row--total");
    } else if (ticket.queueStatus === "approved" && ticket.recoveredAmount > 0) {
      addSummaryRow("Original Draft Subtotal", formatMoney(Math.max(0, baseSubtotal - ticket.recoveredAmount)));
      addSummaryRow("Recovered Revenue", `+${formatMoney(ticket.recoveredAmount)}`, "summary-row--recovery");
      const divider = document.createElement("div");
      divider.className = "summary-divider";
      summary.appendChild(divider);
      addSummaryRow("Approved Total", formatMoney(baseSubtotal), "summary-row--total");
    } else {
      addSummaryRow("Subtotal Billed", formatMoney(baseSubtotal));
      const divider = document.createElement("div");
      divider.className = "summary-divider";
      summary.appendChild(divider);
      addSummaryRow(
        ticket.queueStatus === "approved" ? "Approved Total" : "Verified Total",
        formatMoney(baseSubtotal),
        "summary-row--total"
      );
    }

    const footnote = document.createElement("p");
    footnote.className = "invoice-footnote";
    footnote.textContent = "Human sign-off required \u00b7 Auto write-back disabled";
    summary.appendChild(footnote);

    body.appendChild(summary);
    card.append(header, body);
    return card;
  }

  function updateDecisionFooter(ticket) {
    if (!ticket) {
      btnApprovePrimary.disabled = true;
      btnApprovePrimaryLabel.textContent = "Approve Closeout";
      btnApproveAsIs.hidden = true;
      btnFlagTech.disabled = true;
      btnManualOverride.disabled = true;
      return;
    }

    const baseSubtotal = getBaseSubtotal(ticket);
    const recoveryTotal = getPotentialRecoveryTotal(ticket);
    const isApproved = ticket.queueStatus === "approved";

    if (isApproved) {
      btnApprovePrimary.disabled = true;
      btnApprovePrimaryLabel.textContent =
        ticket.resolutionMode === "corrected"
          ? `Approved (${formatMoney(baseSubtotal)})`
          : `Signed Off (${formatMoney(baseSubtotal)})`;
      btnApproveAsIs.hidden = true;
      btnFlagTech.disabled = true;
      btnManualOverride.disabled = true;
      return;
    }

    btnApprovePrimary.disabled = false;
    btnFlagTech.disabled = ticket.queueStatus === "exception";
    btnManualOverride.disabled = false;

    if (hasOpenVariance(ticket)) {
      const correctedTotal = baseSubtotal + recoveryTotal;
      btnApprovePrimaryLabel.textContent = `Approve with Correction (${formatMoney(correctedTotal)})`;
      btnApproveAsIs.hidden = false;
      btnApproveAsIs.disabled = false;
      btnApproveAsIsLabel.textContent = `Approve As-Is (${formatMoney(baseSubtotal)})`;
    } else {
      btnApprovePrimaryLabel.textContent = `Approve Closeout (${formatMoney(baseSubtotal)})`;
      btnApproveAsIs.hidden = true;
    }
  }

  function renderReconciliationSheet() {
    const visible = getVisibleTickets(state.activeTab);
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
    updateDecisionFooter(ticket);

    if (!ticket) {
      const empty = document.createElement("div");
      empty.className = "sheet-empty";
      const h2 = document.createElement("h2");
      h2.textContent =
        state.searchQuery.trim()
          ? "No matching work orders"
          : state.activeTab === "queue"
            ? "Closeout queue cleared"
            : state.activeTab === "flagged"
              ? "No flagged exceptions"
              : "No approved closeouts";
      const p = document.createElement("p");
      p.textContent =
        "Switch tabs, clear your filter, or open Dev JSON in the top bar to test a custom Job payload against POST /review.";
      empty.append(h2, p);
      sheetContentEl.appendChild(empty);
      return;
    }

    // 1. Breadcrumb, Title + Risk Pill, Metadata Row
    const header = document.createElement("header");
    header.className = "detail-header";

    const crumb = document.createElement("div");
    crumb.className = "breadcrumb";
    const tabLabel =
      state.activeTab === "queue"
        ? "Queue"
        : state.activeTab === "flagged"
          ? "Flagged"
          : "Approved";
    const crumbRoot = document.createElement("span");
    crumbRoot.textContent = tabLabel;
    const crumbSep = document.createElement("span");
    crumbSep.className = "breadcrumb-sep";
    crumbSep.textContent = "/";
    const crumbCur = document.createElement("span");
    crumbCur.className = "breadcrumb-current";
    crumbCur.textContent = `Ticket ${ticket.id}`;
    crumb.append(crumbRoot, crumbSep, crumbCur);

    const titleRow = document.createElement("div");
    titleRow.className = "detail-title-row";

    const h2 = document.createElement("h2");
    h2.className = "detail-title";
    const idSpan = document.createElement("span");
    idSpan.className = "sheet-title-id";
    idSpan.textContent = ticket.id;
    h2.append(idSpan, document.createTextNode(` \u2014 ${ticket.customer}`));

    const riskPill = document.createElement("span");
    const openRecovery = getPotentialRecoveryTotal(ticket);
    const stagedCount = getStagedItems(ticket).length;
    const unstagedCount = getUnstagedItems(ticket).length;

    if (ticket.queueStatus === "approved") {
      if (ticket.resolutionMode === "corrected" && ticket.recoveredAmount > 0) {
        riskPill.className = "risk-pill risk-pill--emerald";
        riskPill.append(
          createIcon("checkCircle", 13),
          document.createTextNode(`APPROVED \u00b7 +${formatMoney(ticket.recoveredAmount)} RECOVERED`)
        );
      } else if (ticket.resolutionMode === "waived" || ticket.resolutionMode === "override") {
        riskPill.className = "risk-pill risk-pill--slate";
        riskPill.append(
          createIcon("shieldCheck", 13),
          document.createTextNode("APPROVED \u00b7 VARIANCE WAIVED")
        );
      } else {
        riskPill.className = "risk-pill risk-pill--emerald";
        riskPill.append(
          createIcon("checkCircle", 13),
          document.createTextNode("APPROVED FOR CLOSEOUT")
        );
      }
    } else if (stagedCount > 0 && unstagedCount === 0) {
      riskPill.className = "risk-pill risk-pill--cobalt";
      riskPill.append(
        createIcon("checkCircle", 13),
        document.createTextNode(`CORRECTION STAGED: +${formatMoney(openRecovery)}`)
      );
    } else if (openRecovery > 0) {
      riskPill.className = "risk-pill risk-pill--amber";
      riskPill.append(
        createIcon("alertTriangle", 13),
        document.createTextNode(`OMISSION FLAGGED: +${formatMoney(openRecovery)} RISK`)
      );
    } else if (ticket.queueStatus === "exception") {
      riskPill.className = "risk-pill risk-pill--amber";
      riskPill.append(createIcon("flag", 13), document.createTextNode("HELD FOR TECH REVIEW"));
    } else {
      riskPill.className = "risk-pill risk-pill--emerald";
      riskPill.append(createIcon("checkCircle", 13), document.createTextNode("NO RULE FLAGS \u00b7 READY"));
    }

    titleRow.append(h2, riskPill);

    const metaRow = document.createElement("div");
    metaRow.className = "detail-meta-row";

    const addMeta = (iconName, label, value, mono = false) => {
      const item = document.createElement("span");
      item.className = "meta-item";
      item.appendChild(createIcon(iconName, 14));
      const l = document.createElement("span");
      l.className = "meta-label";
      l.textContent = `${label}:`;
      const v = document.createElement("span");
      if (mono) v.className = "meta-mono";
      v.textContent = value;
      item.append(l, v);
      metaRow.appendChild(item);
    };

    addMeta("calendar", "Service Date", ticket.serviceDate);
    addMeta("user", "Tech", ticket.tech);
    addMeta("hash", "Ticket", ticket.ticketCode, true);
    addMeta("wrench", "Equipment", `${ticket.equipment} (${ticket.jobType})`);

    header.append(crumb, titleRow, metaRow);

    // 2. Actionable AI Audit Banner
    const banner = buildAuditBanner(ticket);

    // 3. Balanced 2-Column Evidence Grid
    const grid = document.createElement("div");
    grid.className = "evidence-grid";
    grid.append(renderNotesCard(ticket), renderInvoiceCard(ticket));

    sheetContentEl.append(header, banner, grid);

    // 4. Optional Live FastAPI /review diagnostic strip (only after Dev Inspector run)
    if (ticket.liveReview) {
      const liveCard = document.createElement("div");
      liveCard.className = "live-review-card";

      const label = document.createElement("span");
      label.className = "live-review-label";
      label.textContent = "LIVE FASTAPI /REVIEW";

      const meta = document.createElement("span");
      meta.className = "live-review-meta";
      const omissions = (ticket.liveReview.possible_omissions || []).length
        ? ticket.liveReview.possible_omissions.join(", ")
        : "none";
      meta.textContent =
        `status: ${ticket.liveReview.status} \u00b7 possible_omissions: [${omissions}] \u00b7 requires_human_approval: ${ticket.liveReview.requires_human_approval}`;

      liveCard.append(label, meta);
      sheetContentEl.appendChild(liveCard);
    }
  }

  function render() {
    updateTabCounts();
    updateRecoveredKpi(false);
    renderQueueList();
    renderReconciliationSheet();
  }

  function switchTab(tab) {
    if (state.activeTab === tab) return;
    state.activeTab = tab;
    const visible = getVisibleTickets(tab);
    state.selectedId = visible.length > 0 ? visible[0].id : null;
    syncUrlState(true);
    render();
  }

  function navigateRelative(delta) {
    const visible = getVisibleTickets(state.activeTab);
    if (visible.length <= 1) return;
    const currentIdx = visible.findIndex((t) => t.id === state.selectedId);
    const base = currentIdx === -1 ? 0 : currentIdx;
    const nextIdx = (base + delta + visible.length) % visible.length;
    state.selectedId = visible[nextIdx].id;
    syncUrlState(false);
    render();
    const activeCard = ticketListEl.querySelector('[aria-selected="true"]');
    if (activeCard) {
      activeCard.scrollIntoView({ block: "nearest" });
    }
  }

  function applyDecision(decision, overrideReason = "") {
    const ticket = getSelectedTicket();
    if (!ticket) return;
    if (decision !== "flag" && ticket.queueStatus === "approved") return;
    if (decision === "flag" && ticket.queueStatus === "exception") return;

    const visibleBefore = getVisibleTickets(state.activeTab);
    const idxBefore = visibleBefore.findIndex((t) => t.id === ticket.id);

    const snapshot = {
      ticketId: ticket.id,
      previousTab: state.activeTab,
      previousSelectedId: state.selectedId,
      previousTicketState: structuredClone(ticket)
    };

    let toastMsg = "";
    let pulseKpi = false;

    if (decision === "approve-primary") {
      if (hasOpenVariance(ticket)) {
        const addedItems = ticket.missingItems || [];
        const recovered = addedItems.reduce((sum, item) => sum + Number(item.amount || 0), 0);
        addedItems.forEach((item) => {
          const nextCode = String(ticket.invoiceLines.length + 1).padStart(2, "0");
          ticket.invoiceLines.push({
            code: nextCode,
            desc: item.desc,
            qty: item.qty || "1.0 unit",
            unitPrice: item.unitPrice ?? item.amount,
            amount: item.amount,
            recovered: true
          });
        });
        ticket.billedPartsCount = Number(ticket.billedPartsCount || 0) + addedItems.length;
        ticket.missingItems = [];
        ticket.queueStatus = "approved";
        ticket.resolutionMode = "corrected";
        ticket.recoveredAmount = recovered;
        ticket.ruleStamp = "APPROVED";
        ticket.stampKind = "approved";
        ticket.summary = `Approved \u00b7 +${formatMoney(recovered)} recovered`;
        pulseKpi = recovered > 0;
        toastMsg = `${ticket.id} approved with correction (+${formatMoney(recovered)} recovered)`;
      } else {
        ticket.queueStatus = "approved";
        ticket.resolutionMode = "clean";
        ticket.recoveredAmount = 0;
        ticket.ruleStamp = "APPROVED";
        ticket.stampKind = "approved";
        ticket.summary = "Approved closeout";
        toastMsg = `${ticket.id} ${ticket.customer} approved`;
      }
    } else if (decision === "approve-asis" || decision === "override") {
      (ticket.missingItems || []).forEach((item) => {
        item.added = false;
        item.tag = "WAIVED";
      });
      ticket.queueStatus = "approved";
      ticket.resolutionMode = decision === "override" ? "override" : "waived";
      ticket.recoveredAmount = 0;
      ticket.waivedNote =
        overrideReason.trim() ||
        "Office reviewer waived detected omission and approved draft invoice as-is.";
      ticket.ruleStamp = "APPROVED";
      ticket.stampKind = "approved";
      ticket.summary =
        decision === "override" ? "Approved \u00b7 Manual override" : "Approved \u00b7 Variance waived";
      toastMsg =
        decision === "override"
          ? `${ticket.id} manual override recorded`
          : `${ticket.id} approved as-is (variance waived)`;
    } else if (decision === "flag") {
      ticket.queueStatus = "exception";
      ticket.ruleStamp = "FLAGGED";
      ticket.stampKind = "flagged";
      if (!ticket.summary.toLowerCase().includes("missing") && !ticket.summary.toLowerCase().includes("unbilled")) {
        ticket.summary = "Flagged for tech review";
      }
      toastMsg = `${ticket.id} flagged for technician review`;
    }

    const visibleAfter = getVisibleTickets(state.activeTab);
    if (visibleAfter.length > 0) {
      if (decision !== "flag") {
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
    if (pulseKpi) {
      updateRecoveredKpi(true);
    }
    showUndoToast(toastMsg, snapshot);
  }

  function showUndoToast(message, snapshot) {
    clearUndoTimer();
    state.undoSnapshot = snapshot;
    undoToastText.textContent = message;
    undoToastEl.hidden = false;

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

  // Manual Override Modal
  function openOverrideModal() {
    const ticket = getSelectedTicket();
    if (!ticket || ticket.queueStatus === "approved") return;
    state.overrideOpen = true;
    overrideSubtitleEl.textContent =
      `Ticket ${ticket.id} (${ticket.customer}) \u00b7 Human sign-off only; auto write-back remains disabled.`;
    overrideReasonEl.value = "";
    overrideBackdrop.hidden = false;
    overrideModal.hidden = false;
    overrideReasonEl.focus();
  }

  function closeOverrideModal() {
    if (!state.overrideOpen) return;
    state.overrideOpen = false;
    overrideBackdrop.hidden = true;
    overrideModal.hidden = true;
    btnManualOverride.focus();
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
    const items = [
      ...ticket.invoiceLines.map((line) => line.desc),
      ...getStagedItems(ticket).map((item) => item.desc)
    ];
    return {
      job_id: ticket.id,
      technician_notes: ticket.notesParagraphs.join("\n\n"),
      invoice_items: items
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

  function setDrawerEndpoint(endpoint) {
    state.drawerEndpoint = endpoint;
    document.querySelectorAll(".endpoint-btn").forEach((btn) => {
      const active = btn.getAttribute("data-endpoint") === endpoint;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    drawerSubmitLabel.textContent = `Send POST ${endpoint}`;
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
    btnDevJson.focus();
  }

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

    const prevMap = new Map(ticket.invoiceLines.map((l) => [l.desc.toLowerCase(), l]));
    ticket.invoiceLines = (payload.invoice_items || []).map((desc, idx) => {
      const existing = prevMap.get(String(desc).toLowerCase());
      return {
        code: String(idx + 1).padStart(2, "0"),
        desc: String(desc),
        qty: existing ? existing.qty : "1.0 unit",
        unitPrice: existing ? (existing.unitPrice ?? existing.amount) : 0,
        amount: existing ? existing.amount : 0
      };
    });

    const omissions = Array.isArray(result.possible_omissions) ? result.possible_omissions : [];
    const qtyDiffs = Array.isArray(result.quantity_discrepancies) ? result.quantity_discrepancies : [];
    const needsVer = Array.isArray(result.needs_verification) ? result.needs_verification : [];

    ticket.highlightPhrase = findEvidencePhrase(
      String(payload.technician_notes || ""),
      omissions.length ? omissions : qtyDiffs.length || needsVer.length ? ["refrigerant"] : []
    );

    if (result.status === "review_needed") {
      const defaultPrices = { refrigerant: 187.5, capacitor: 95.0, contactor: 185.0 };
      const labels = [
        ...omissions,
        ...qtyDiffs.map((d) => `${d.grade} qty mismatch`),
        ...needsVer.map((v) => `${v.item} check`)
      ];
      ticket.queueStatus = "pending";
      ticket.resolutionMode = null;
      ticket.recoveredAmount = 0;
      ticket.ruleStamp = "FLAGGED";
      ticket.stampKind = "flagged";
      ticket.summary = omissions.length
        ? `Possible omission: ${omissions.join(", ")}`
        : "Quantity / evidence check";
      ticket.missingItems = omissions.map((item, i) => ({
        id: `live-${ticket.slug}-${item}-${i}`,
        desc: `Possible unbilled ${item}`,
        qty: "1.0 unit",
        unitPrice: defaultPrices[item] || 0,
        amount: defaultPrices[item] || 0,
        tag: "MISSING FROM INVOICE",
        added: false
      }));
      ticket.auditSummary =
        `Live POST /review returned review_needed (${labels.join("; ")}). Held for manual office sign-off.`;
    } else {
      ticket.queueStatus = "pending";
      ticket.resolutionMode = null;
      ticket.recoveredAmount = 0;
      ticket.ruleStamp = "READY";
      ticket.stampKind = "ready";
      ticket.summary = "No rule flags";
      ticket.missingItems = [];
      ticket.auditSummary =
        "Live POST /review returned no_rule_flags. Human approval still required before posting.";
    }

    render();
  }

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

    const endpoint = state.drawerEndpoint === "/review-packet" ? "/review-packet" : "/review";
    drawerSubmitBtn.disabled = true;
    drawerMetaEl.textContent = `Calling POST ${endpoint}\u2026`;
    const t0 = performance.now();

    try {
      const response = await fetch(endpoint, {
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
      drawerMetaEl.textContent = `POST ${endpoint} \u00b7 ${elapsedMs} ms`;

      if (response.ok && endpoint === "/review") {
        applyLiveReviewToTicket(parsed, data);
      } else if (!response.ok) {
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

  function handleSearchChange(value) {
    state.searchQuery = value;
    if (headerSearchEl.value !== value) headerSearchEl.value = value;
    if (queueSearchEl.value !== value) queueSearchEl.value = value;
    render();
  }

  // Wire UI event handlers
  document.querySelectorAll(".pill-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-tab");
      if (tab) switchTab(tab);
    });
  });

  document.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const next = chip.getAttribute("data-filter");
      if (next && next !== state.queueFilter) {
        state.queueFilter = next;
        render();
      }
    });
  });

  document.querySelectorAll(".endpoint-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ep = btn.getAttribute("data-endpoint");
      if (ep) setDrawerEndpoint(ep);
    });
  });

  headerSearchEl.addEventListener("input", (e) => handleSearchChange(e.target.value));
  queueSearchEl.addEventListener("input", (e) => handleSearchChange(e.target.value));

  btnApprovePrimary.addEventListener("click", () => applyDecision("approve-primary"));
  btnApproveAsIs.addEventListener("click", () => applyDecision("approve-asis"));
  btnFlagTech.addEventListener("click", () => applyDecision("flag"));
  btnManualOverride.addEventListener("click", () => openOverrideModal());
  btnDevJson.addEventListener("click", () => openDrawer());

  mobilePrevBtn.addEventListener("click", () => navigateRelative(-1));
  mobileNextBtn.addEventListener("click", () => navigateRelative(1));

  undoToastBtn.addEventListener("click", () => performUndo());

  overrideCloseBtn.addEventListener("click", () => closeOverrideModal());
  overrideCancelBtn.addEventListener("click", () => closeOverrideModal());
  overrideBackdrop.addEventListener("click", () => closeOverrideModal());
  overrideForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const note = overrideReasonEl.value.trim();
    if (!note) return;
    closeOverrideModal();
    applyDecision("override", note);
  });

  drawerCloseBtn.addEventListener("click", () => closeDrawer());
  drawerBackdrop.addEventListener("click", () => closeDrawer());
  drawerResetBtn.addEventListener("click", () => populateDrawerForSelected());
  drawerSubmitBtn.addEventListener("click", () => submitLiveReview());

  window.addEventListener("popstate", () => {
    hydrateFromUrl();
    render();
  });

  // Keyboard-first triage: Cmd+K/Ctrl+K search, J/K & ArrowUp/ArrowDown navigate,
  // A approve, F flag, Esc close drawer/modal or clear search focus.
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (state.drawerOpen) closeDrawer();
      if (state.overrideOpen) closeOverrideModal();
      const target =
        window.getComputedStyle(headerSearchEl).display !== "none" &&
        headerSearchEl.offsetParent !== null
          ? headerSearchEl
          : queueSearchEl;
      if (target) {
        target.focus();
        target.select();
      }
      return;
    }

    if (event.key === "Escape") {
      if (state.overrideOpen) {
        event.preventDefault();
        closeOverrideModal();
        return;
      }
      if (state.drawerOpen) {
        event.preventDefault();
        closeDrawer();
        return;
      }
      if (document.activeElement === headerSearchEl || document.activeElement === queueSearchEl) {
        event.preventDefault();
        if (state.searchQuery) {
          handleSearchChange("");
        }
        document.activeElement.blur();
      }
      return;
    }

    // Never hijack single-key shortcuts while typing in inputs or when a dialog/drawer is open.
    const tag = document.activeElement ? document.activeElement.tagName : "";
    if (
      state.drawerOpen ||
      state.overrideOpen ||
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
    if (key === "j" || event.key === "ArrowDown") {
      event.preventDefault();
      navigateRelative(1);
    } else if (key === "k" || event.key === "ArrowUp") {
      event.preventDefault();
      navigateRelative(-1);
    } else if (key === "a") {
      event.preventDefault();
      applyDecision("approve-primary");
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
