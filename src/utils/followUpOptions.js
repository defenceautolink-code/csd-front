export const FOLLOW_UP_STATUS_OPTIONS = [
  "Interested / Call Back",
  "Quotation Requested",
  "Quotation Sent",
  "Negotiation / Price Discussion",
  "Not Reachable / Busy",
  "Lost to Competitor / Lost of Lead",
  "Booking Done",
  "Delivered",
];

export const MANUAL_FOLLOW_UP_STATUS_OPTIONS = [
  "Interested / Call Back",
  "Quotation Requested",
  "Negotiation / Price Discussion",
  "Not Reachable / Busy",
  "Lost to Competitor / Lost of Lead",
];

export const RECORDING_ELIGIBLE_FOLLOW_UP_STATUSES = [
  "Interested / Call Back",
  "Quotation Requested",
  "Negotiation / Price Discussion",
];

export const isRecordingEligibleStatus = (status) =>
  RECORDING_ELIGIBLE_FOLLOW_UP_STATUSES.includes(String(status || "").trim());

export const isSystemFollowUpType = (type) => {
  const t = String(type || "").toLowerCase();
  return (
    t.includes("quotation") ||
    t.includes("deal converted") ||
    t.includes("cancellation") ||
    t.includes("delivered") ||
    t.includes("system")
  );
};

export const FOLLOW_UP_INQUIRY_SOURCES = [
  { value: "Telephonic", label: "Telephonic" },
  { value: "Walk-in", label: "Walk-in" },
  { value: "Reference", label: "Reference" },
  { value: "Digital Marketing", label: "Digital Marketing" },
  { value: "Event Inquiry", label: "Event Inquiry" },
  { value: "Website / Application", label: "Website / Application" },
];

export const getCurrentTimeHHMM = () => {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, "0");
  const m = String(now.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
};

export const toTimeInputValue = (val, fallback = "") => {
  if (!val) return fallback;
  const s = String(val).trim();
  if (/^\d{2}:\d{2}$/.test(s)) return s;
  const ampm = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampm) {
    let hh = parseInt(ampm[1], 10);
    const mm = ampm[2];
    const period = ampm[3].toUpperCase();
    if (period === "PM" && hh < 12) hh += 12;
    if (period === "AM" && hh === 12) hh = 0;
    return `${String(hh).padStart(2, "0")}:${mm}`;
  }
  return fallback;
};

export const getLoggedInUserReceivedBy = () => {
  if (typeof window === "undefined") return "";
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return "";
    const u = JSON.parse(raw);
    const name = u?.name || "";
    const roleRaw = typeof u?.role === "object" ? (u.role?.title || u.role?.name || "") : (u?.role || "");
    const roleNorm = String(roleRaw).trim().toLowerCase();
    let roleDisplay = "";
    if (roleNorm === "receptionist" || roleNorm === "backoffice") {
      roleDisplay = "Backoffice";
    } else if (roleRaw) {
      roleDisplay = String(roleRaw)
        .replace(/[_-]+/g, " ")
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
    }
    if (name && roleDisplay) return `${name} (${roleDisplay})`;
    return name || roleDisplay || "";
  } catch {
    return "";
  }
};

export const normalizeAccessoriesDiscount = (val) => {
  const raw = String(val ?? "").trim();
  if (!raw || /^0+(\.0+)?$/.test(raw)) return "0";
  const trailingZero = raw.match(/^(\d+)\.00$/);
  if (trailingZero) return trailingZero[1];
  return raw.slice(0, 255);
};

export const parseAccessoriesNumeric = (val) => {
  const norm = normalizeAccessoriesDiscount(val);
  return /^\d+(\.\d+)?$/.test(norm) ? Math.max(0, Number(norm)) : 0;
};

export const hasAccessoriesValue = (val) => {
  const norm = normalizeAccessoriesDiscount(val);
  if (!norm || norm === "0") return false;
  return !/^\d+(\.\d+)?$/.test(norm) || Number(norm) > 0;
};

export const formatAccessoriesDisplay = (val) => {
  const norm = normalizeAccessoriesDiscount(val);
  if (!hasAccessoriesValue(norm)) return "₹0";
  if (/^\d+(\.\d+)?$/.test(norm)) {
    return `₹${Number(norm).toLocaleString("en-IN")}`;
  }
  return norm;
};

export const extractApiErrorMessage = (err, fallback = "Something went wrong. Please try again.") => {
  const data = err?.response?.data;
  if (data?.errors && typeof data.errors === "object") {
    const firstList = Object.values(data.errors).flat().filter(Boolean);
    if (firstList.length > 0) return String(firstList[0]);
  }
  if (data?.message && data.message !== "Validation failed") return String(data.message);
  if (data?.error) return String(data.error);
  if (data?.message) return String(data.message);
  if (err?.message) return String(err.message);
  return fallback;
};

/**
 * Normalize a dashboard/URL `outcome` query param (short or full label)
 * to the canonical option in FOLLOW_UP_STATUS_OPTIONS.
 */
export const normalizeFollowUpOutcomeFilter = (raw) => {
  const val = String(raw || "").trim();
  if (!val || val.toLowerCase() === "all") return "";
  const exact = FOLLOW_UP_STATUS_OPTIONS.find(
    (opt) => opt.toLowerCase() === val.toLowerCase()
  );
  if (exact) return exact;

  const lower = val.toLowerCase();
  if (lower.includes("interested") || lower.includes("call back")) {
    return "Interested / Call Back";
  }
  if (lower.includes("delivered")) {
    return "Delivered";
  }
  if (lower.includes("negotiation") || lower.includes("price")) {
    return "Negotiation / Price Discussion";
  }
  if (lower.includes("reachable") || lower.includes("busy")) {
    return "Not Reachable / Busy";
  }
  if (lower.includes("lost")) {
    return "Lost to Competitor / Lost of Lead";
  }
  if (lower.includes("booking") || lower.includes("deal") || lower.includes("won")) {
    return "Booking Done";
  }
  if (lower.includes("quotation") || lower.includes("quote")) {
    if (lower.includes("sent") || lower.includes("send")) {
      return "Quotation Sent";
    }
    return "Quotation Requested";
  }
  return val;
};

const isBookingStatusText = (val) => {
  const s = String(val || "").trim().toLowerCase();
  if (!s || s.includes("cancel")) return false;
  return (
    s.includes("booking") ||
    s.includes("deal") ||
    s.includes("won") ||
    s.includes("delivered")
  );
};

/**
 * Determine whether a lead / follow-up item already has Booking Done (or an active deal).
 */
export const isLeadBookingDone = (target, convertedLeadIds = []) => {
  if (!target || typeof target !== "object") return false;

  const statusCandidates = [
    target.status_name,
    target.status?.name,
    typeof target.status === "string" ? target.status : "",
    target.lead_status,
    target.lead_status_name,
    target.outcome,
    target.rawLead?.status_name,
    target.rawLead?.status?.name,
    target.lead?.status_name,
    target.lead?.status?.name,
  ];
  if (statusCandidates.some(isBookingStatusText)) return true;

  if (target.deal_id || target.rawLead?.deal_id || target.lead?.deal_id) return true;

  const hasActiveDeal = (deals) =>
    Array.isArray(deals) &&
    deals.some((d) => String(d?.deal_status || "").toLowerCase() !== "cancelled");

  if (
    hasActiveDeal(target.deals) ||
    hasActiveDeal(target.rawLead?.deals) ||
    hasActiveDeal(target.lead?.deals)
  ) {
    return true;
  }

  const latestDeal =
    target.latest_deal ||
    target.latestDeal ||
    target.rawLead?.latest_deal ||
    target.rawLead?.latestDeal ||
    target.lead?.latest_deal ||
    target.lead?.latestDeal;
  if (latestDeal && String(latestDeal.deal_status || "").toLowerCase() !== "cancelled") {
    return true;
  }

  if (Array.isArray(convertedLeadIds) && convertedLeadIds.length > 0) {
    const lid = target.lead_id || target.id;
    if (lid && convertedLeadIds.some((id) => String(id) === String(lid))) {
      return true;
    }
  }

  return false;
};
