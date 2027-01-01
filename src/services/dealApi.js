import api from "@/lib/axios";
import {
  normalizeAccessoriesDiscount,
  parseAccessoriesNumeric,
  hasAccessoriesValue,
} from "@/utils/followUpOptions";
import { parseQuotationItemsToBreakdown } from "@/utils/priceBreakdown";

const CONVERTED_LEADS_KEY = "csd_converted_lead_ids";

export const DELIVERY_STAGE_OPTIONS = [
  { value: "csd_id_done", label: "CSD ID Done" },
  { value: "loan_sanction_done", label: "Loan Sanction Done" },
  { value: "demand_done", label: "Demand Done" },
  { value: "demand_approval_done", label: "Demand Approval Done" },
  { value: "loan_payment_done", label: "Loan Payment Done" },
  { value: "customer_payment_done", label: "Customer Payment Done" },
  { value: "po_released", label: "PO Released" },
  { value: "delivered", label: "Delivered" },
];

const DELIVERY_STAGE_LABEL_MAP = {
  ...Object.fromEntries(DELIVERY_STAGE_OPTIONS.map((opt) => [opt.value, opt.label])),
  booking_confirmed: "Booking Confirmed",
  in_transit: "In Transit",
  ready_for_delivery: "Ready for Delivery",
  cancelled: "Cancelled",
};

export function formatDeliveryStageLabel(stage) {
  if (!stage) return "Booking Confirmed";
  const key = String(stage).trim().toLowerCase();
  if (DELIVERY_STAGE_LABEL_MAP[key]) return DELIVERY_STAGE_LABEL_MAP[key];
  return String(stage)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getDeliveryStageBadgeClass(stage) {
  const s = String(stage || "").trim().toLowerCase();
  if (s === "delivered" || s.includes("delivered")) return "bg-success text-white";
  if (s === "po_released" || s.includes("ready")) return "bg-primary text-white";
  if (
    s === "loan_payment_done" ||
    s === "customer_payment_done" ||
    s === "demand_approval_done" ||
    s.includes("transit")
  ) {
    return "bg-info text-dark";
  }
  if (
    s === "csd_id_done" ||
    s === "loan_sanction_done" ||
    s === "demand_done" ||
    s.includes("discount_pending")
  ) {
    return "bg-warning-subtle text-dark border border-warning-subtle";
  }
  if (s.includes("discount_rejected") || s.includes("cancel")) return "bg-danger text-white";
  return "bg-secondary text-white";
}

/**
 * Normalizes deal data returned from Laravel Backend API
 */
export function normalizeDeal(d) {
  if (!d) return null;
  const totalAmount = Number(d.total_amount) || 0;
  const cashDiscount = Number(d.cash_discount) || 0;
  const accessoriesDiscount = normalizeAccessoriesDiscount(d.accessories_discount);
  const accessoriesNumeric = parseAccessoriesNumeric(accessoriesDiscount);
  const otherDiscount = Number(d.other_discount) || 0;
  const discountAmount = Number(d.discount_amount) || (cashDiscount + accessoriesNumeric + otherDiscount);
  const netAmount =
    d.net_amount !== undefined && d.net_amount !== null
      ? Number(d.net_amount)
      : Math.max(0, totalAmount - discountAmount);

  // Normalize payments and extract Reference, Bank, and Received By with fallbacks
  const rawPayments = Array.isArray(d.payments) ? d.payments : [];
  const normalizedPayments = rawPayments.map((p) => {
    let ref =
      p.transaction_reference ||
      p.reference_no ||
      p.reference_number ||
      p.reference ||
      p.transaction_id ||
      p.txn_id ||
      p.utr ||
      p.utr_number ||
      "";

    let bank = p.bank_name || p.bank || "";

    let recBy =
      p.received_by ||
      p.received_by_name ||
      p.recorded_by_name ||
      p.recorded_by?.name ||
      p.user?.name ||
      p.collected_by ||
      "";

    // Fallback extraction from notes if backend didn't store direct column values
    if (typeof p.notes === "string" && p.notes) {
      if (!ref) {
        const refMatch = p.notes.match(/(?:UTR\/Ref|UTR|Ref|Reference):\s*([^,\)\n•]+)/i);
        if (refMatch && refMatch[1]) ref = refMatch[1].trim();
      }
      if (!bank) {
        const bankMatch = p.notes.match(/Bank:\s*([^,\)\n•]+)/i);
        if (bankMatch && bankMatch[1]) bank = bankMatch[1].trim();
      }
      if (!recBy) {
        const recMatch = p.notes.match(/Received By:\s*([^,\)\n•]+)/i);
        if (recMatch && recMatch[1]) recBy = recMatch[1].trim();
      }
    }

    let invNo = p.invoice_no || p.invoice_number || "";
    if (!invNo && typeof p.notes === "string" && p.notes) {
      const invMatch = p.notes.match(/(?:Invoice(?:\s*No)?|INV):\s*([^,\)\n•]+)/i);
      if (invMatch && invMatch[1]) invNo = invMatch[1].trim();
    }
    if (!invNo) {
      const pDate = new Date(p.payment_date || p.created_at || Date.now());
      const y = isNaN(pDate.getFullYear()) ? new Date().getFullYear() : pDate.getFullYear();
      const m = isNaN(pDate.getMonth()) ? "01" : String(pDate.getMonth() + 1).padStart(2, "0");
      const pIdNum = p.id ? String(1000 + Number(p.id)) : "1042";
      invNo = `DAL-/${y}/${m}/${pIdNum}`;
    }

    return {
      ...p,
      invoice_no: invNo,
      status: p.status === "rejected" ? "rejected" : (p.status || "cleared"),
      approval_stage: p.approval_stage || "approved",
      approval_action_note: p.approval_action_note || "",
      transaction_reference: ref,
      bank_name: bank,
      received_by: recBy,
    };
  });

  const validPaymentsSum = normalizedPayments
    .filter((p) => {
      if (p.status === "rejected") return false;
      const stage = String(p.approval_stage || "approved").toLowerCase();
      return stage === "approved";
    })
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const backendPaid = Number(d.total_paid ?? d.paid_amount ?? 0);
  const paidAmount = Math.max(backendPaid, validPaymentsSum);
  const balanceAmount = Math.max(0, netAmount - paidAmount);

  // Determine computed payment status
  let paymentStatus = "Pending";
  if (balanceAmount === 0 && paidAmount > 0) {
    paymentStatus = "Fully Paid";
  } else if (paidAmount > 0) {
    paymentStatus = "Partially Paid";
  } else if (d.payment_status === "paid") {
    paymentStatus = "Fully Paid";
  } else if (d.payment_status === "partially_paid") {
    paymentStatus = "Partially Paid";
  }

  // Preserve true vehicle delivery stage (never expose discount statuses as delivery stage)
  const rawStage = String(d.deal_status || "booking_confirmed").toLowerCase();
  const dealStage =
    rawStage === "discount_pending" || rawStage === "discount_rejected"
      ? "booking_confirmed"
      : d.deal_status || "booking_confirmed";

  let discountApprovalStatus = String(d.discount_approval_status || "").toLowerCase();
  if (!discountApprovalStatus) {
    if (rawStage === "discount_pending") discountApprovalStatus = "pending";
    else if (rawStage === "discount_rejected") discountApprovalStatus = "rejected";
    else if (discountAmount > 0 || hasAccessoriesValue(accessoriesDiscount)) discountApprovalStatus = "approved";
    else discountApprovalStatus = "none";
  }

  return {
    ...d,
    id: d.id,
    deal_number: d.deal_number || `#DEAL-${d.id}`,
    customer_name: d.customer_name || d.lead?.name || "Customer",
    customer_phone: d.customer_phone || d.lead?.phone || "",
    customer_email: d.customer_email || d.lead?.email || "",
    model_variant: d.model_variant || d.lead?.model_variant || "Standard Variant",
    vehicle_segment: d.vehicle_segment || d.lead?.vehicle_segment || "4 Wheeler",
    color: d.color || "Standard",
    vin_chassis_number: d.vin_chassis_number || "",
    engine_number: d.engine_number || "",
    registration_number: d.registration_number || "",
    quotation_id: d.quotation_id || d.lead?.quotation_id || null,
    quotation: d.quotation || null,
    total_amount: totalAmount,
    discount_amount: discountAmount,
    cash_discount: cashDiscount,
    accessories_discount: accessoriesDiscount,
    other_discount: otherDiscount,
    discount_approval_status: discountApprovalStatus,
    latest_discount_approval: d.latest_discount_approval || null,
    net_amount: netAmount,
    paid_amount: paidAmount,
    total_paid: paidAmount,
    balance_amount: balanceAmount,
    balance_due: balanceAmount,
    deal_status: dealStage,
    payment_status: paymentStatus,
    raw_status: d.deal_status,
    expected_delivery_date: d.expected_delivery_date || "",
    actual_delivery_date: d.actual_delivery_date || "",
    notes: d.notes || "",
    has_insurance:
      rawStage === "cancelled" && (!Array.isArray(d.insurances) || d.insurances.length === 0)
        ? "No"
        : d.has_insurance === true ||
          d.has_insurance === 1 ||
          d.has_insurance === "Yes" ||
          d.insurance === "Yes" ||
          d.insurance === true ||
          (Array.isArray(d.insurances) && d.insurances.length > 0) ||
          (typeof d.notes === "string" &&
            (d.notes.toLowerCase().includes("insurance included: yes") ||
              d.notes.toLowerCase().includes("insurance: yes") ||
              d.notes.toLowerCase().includes("insurance:yes") ||
              /insurance.*yes/i.test(d.notes)))
        ? "Yes"
        : "No",
    insurance_amount: Number(d.insurance_amount || 0),
    price_breakdown:
      d.price_breakdown && typeof d.price_breakdown === "object"
        ? d.price_breakdown
        : d.quotation && Array.isArray(d.quotation.items) && d.quotation.items.length > 0
        ? parseQuotationItemsToBreakdown(d.quotation)
        : null,
    pending_price_breakdown: d.pending_price_breakdown || null,
    price_revision_status: d.price_revision_status || "none",
    price_revision_requested_by: d.price_revision_requested_by || null,
    price_revision_manager_id: d.price_revision_manager_id || null,
    price_revision_reason: d.price_revision_reason || "",
    price_revision_action_at: d.price_revision_action_at || null,
    payments: normalizedPayments,
    created_at: d.created_at || new Date().toISOString(),
  };
}

// Helpers for tracking converted leads locally if needed
export function getConvertedLeadIds() {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CONVERTED_LEADS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export function markLeadAsConverted(leadId) {
  if (typeof window === "undefined" || !leadId) return;
  try {
    const ids = getConvertedLeadIds();
    if (!ids.includes(Number(leadId)) && !ids.includes(String(leadId))) {
      ids.push(leadId);
      localStorage.setItem(CONVERTED_LEADS_KEY, JSON.stringify(ids));
      window.dispatchEvent(new Event("csd_leads_converted_updated"));
    }
  } catch (e) {
    console.error("Error marking lead as converted:", e);
  }
}

export const dealApi = {
  /**
   * Convert Lead to Deal 
   * @param {Object} payload
   */
  convertLead: async (payload, leadContext = null) => {
    let currentUserId = 1;
    if (typeof window !== "undefined") {
      try {
        const userStr = localStorage.getItem("user");
        if (userStr) {
          const userObj = JSON.parse(userStr);
          if (userObj?.id) currentUserId = Number(userObj.id);
        }
      } catch (e) { }
    }

    const validExecId =
      payload.sales_executive_id && Number(payload.sales_executive_id) !== 5
        ? Number(payload.sales_executive_id)
        : leadContext?.assigned_to && Number(leadContext.assigned_to) !== 5
          ? Number(leadContext.assigned_to)
          : currentUserId || 1;

    const cashDiscount = Number(payload.cash_discount || 0);
    const accessoriesDiscount = normalizeAccessoriesDiscount(payload.accessories_discount);
    const accessoriesNumeric = parseAccessoriesNumeric(accessoriesDiscount);
    const otherDiscount = Number(payload.other_discount || 0);
    const totalDiscount =
      cashDiscount + accessoriesNumeric + otherDiscount > 0
        ? cashDiscount + accessoriesNumeric + otherDiscount
        : Number(payload.discount_amount || 0);

    const apiPayload = {
      lead_id: Number(payload.lead_id),
      total_amount: Number(payload.total_amount),
      discount_amount: totalDiscount,
      cash_discount: cashDiscount,
      accessories_discount: accessoriesDiscount,
      other_discount: otherDiscount,
      has_insurance: payload.has_insurance !== false,
      insurance: payload.insurance || "Yes",
      color: payload.color ? String(payload.color).trim() : "Standard",
      vin_chassis_number: payload.vin_chassis_number ? String(payload.vin_chassis_number).trim() : "",
      expected_delivery_date: payload.expected_delivery_date || null,
      quotation_id: payload.quotation_id ? Number(payload.quotation_id) : null,
      sales_executive_id: validExecId,
      user_id: currentUserId,
      notes: "Insurance Included: Yes",
      // Insurance Policy Details
      insurance_company: payload.insurance_company ? String(payload.insurance_company).trim() : null,
      policy_number: payload.policy_number ? String(payload.policy_number).trim() : null,
      insurance_type: payload.insurance_type || null,
      policy_start_date: payload.policy_start_date || null,
      policy_expiry_date: payload.policy_expiry_date || null,
      premium_amount: Number(payload.premium_amount || 0),
      insurance_premium: Number(payload.insurance_premium || payload.premium_amount || 0),
      insurance_amount: Number(payload.insurance_amount || payload.premium_amount || 0),
      reminder_days_before: payload.reminder_days_before ? Number(payload.reminder_days_before) : null,
      reminder_date: payload.reminder_date || null,
      vehicle_number: payload.vehicle_number || payload.registration_number || null,
      registration_number: payload.registration_number || payload.vehicle_number || null,
      insurance_notes: payload.insurance_notes ? String(payload.insurance_notes).trim() : null,
    };

    const initialAmount = Number(payload.initial_payment?.amount || 0);
    if (initialAmount > 0) {
      let mode = payload.initial_payment.payment_mode || "upi";
      if (!["cash", "cheque", "upi", "neft_rtgs"].includes(mode)) {
        mode = "neft_rtgs";
      }
      let type = payload.initial_payment.payment_type || "token_advance";
      if (!["token_advance", "down_payment", "part_payment", "refund"].includes(type)) {
        type = "token_advance";
      }

      const refStr = payload.initial_payment.transaction_reference ? String(payload.initial_payment.transaction_reference).trim() : "";
      const bankStr = payload.initial_payment.bank_name ? String(payload.initial_payment.bank_name).trim() : "";
      const initReceivedBy = payload.initial_payment.received_by ? String(payload.initial_payment.received_by).trim() : "";

      const metaParts = [];
      if (refStr) metaParts.push(`UTR: ${refStr}`);
      if (bankStr) metaParts.push(`Bank: ${bankStr}`);
      if (initReceivedBy) metaParts.push(`Received By: ${initReceivedBy}`);
      const metaStr = metaParts.length > 0 ? ` [${metaParts.join(" • ")}]` : "";

      const notesBase = payload.initial_payment.notes ? String(payload.initial_payment.notes).trim() : "Initial booking advance";
      const fullNotes = notesBase + metaStr;

      apiPayload.initial_payment = {
        amount: initialAmount,
        payment_type: type,
        payment_mode: mode,
        status: "cleared",
        payment_status: "cleared",
        is_cleared: 1,
        transaction_reference: refStr,
        reference_no: refStr,
        reference_number: refStr,
        reference: refStr,
        utr: refStr,
        bank_name: bankStr,
        bank: bankStr,
        received_by: initReceivedBy,
        received_by_name: initReceivedBy,
        recorded_by: initReceivedBy,
        notes: fullNotes,
        invoice_no: payload.initial_payment.invoice_no
          ? String(payload.initial_payment.invoice_no).trim()
          : `DAL-/${new Date().getFullYear()}/${String(new Date().getMonth() + 1).padStart(2, "0")}/${Math.floor(1000 + Math.random() * 9000)}`,
      };

      if (refStr) {
        apiPayload.transaction_reference = refStr;
        apiPayload.reference_no = refStr;
      }
      if (bankStr) {
        apiPayload.bank_name = bankStr;
        apiPayload.bank = bankStr;
      }
      if (initReceivedBy) {
        apiPayload.received_by = initReceivedBy;
      }
    }

    try {
      const response = await api.post("/deals/convert-lead", apiPayload);
      const createdPaymentId =
        response?.data?.payment?.id ||
        response?.data?.data?.payment?.id ||
        response?.data?.payment_id;
      if (createdPaymentId) {
        try {
          await api.post(`/payments/${createdPaymentId}/verify`, { action: "clear" });
        } catch (_) { }
      }
      markLeadAsConverted(payload.lead_id);
      window.dispatchEvent(new Event("csd_deals_updated"));
      window.dispatchEvent(new Event("csd_approvals_updated"));
      return response.data;
    } catch (err) {
      console.error("convertLead API error:", err.response?.data || err.message);
      throw err;
    }
  },

  /**
   * Get all deals dynamically from backend with pagination
   */
  getDeals: async (params = {}) => {
    const response = await api.get("/deals", { params });
    if (response.data && Array.isArray(response.data.data)) {
      const normalizedList = response.data.data.map(normalizeDeal);
      return {
        status: true,
        data: normalizedList,
        pagination: response.data.pagination || null,
      };
    }
    return {
      status: true,
      data: [],
      pagination: null,
    };
  },

  /**
   * Get overall analytics & deal metrics directly from database
   */
  getDealStats: async () => {
    const response = await api.get("/deals/stats");
    return response.data;
  },

  /**
   * Get single deal details 
   * @param {number|string} id
   */
  getDeal: async (id) => {
    const response = await api.get(`/deals/${id}`);
    if (response.data?.data) {
      return {
        ...response.data,
        data: normalizeDeal(response.data.data),
      };
    }
    return response.data;
  },

  /**
   * Update an existing deal (delivery status, chassis no, delivery date, notes)
   * @param {number|string} id
   * @param {Object} data
   */
  updateDeal: async (id, data) => {
    const response = await api.put(`/deals/${id}`, data);
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  /**
   * Delete a deal
   * @param {number|string} id
   */
  deleteDeal: async (id) => {
    const response = await api.delete(`/deals/${id}`);
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  /**
   * Restore a soft-deleted deal from trash
   * @param {number|string} id
   */
  restoreDeal: async (id) => {
    const response = await api.post(`/deals/${id}/restore`);
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  /**
   * Permanently delete a deal
   * @param {number|string} id
   */
  forceDeleteDeal: async (id) => {
    const response = await api.delete(`/deals/${id}/force`);
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  /**
   * Add a payment for a deal dynamically 
   * @param {Object} payload 
   */
  addPayment: async (payload) => {
    let mode = payload.payment_mode || "upi";
    if (!["cash", "cheque", "upi", "neft_rtgs"].includes(mode)) {
      mode = "neft_rtgs";
    }
    let type = payload.payment_type || "down_payment";
    if (!["token_advance", "down_payment", "part_payment", "refund"].includes(type)) {
      type = "part_payment";
    }

    const refStr = payload.transaction_reference ? String(payload.transaction_reference).trim() : "";
    const bankStr = payload.bank_name ? String(payload.bank_name).trim() : "";
    const receivedBy = payload.received_by ? String(payload.received_by).trim() : "";

    const now = new Date();
    const yr = now.getFullYear();
    const mo = String(now.getMonth() + 1).padStart(2, "0");
    const randSeq = Math.floor(1000 + Math.random() * 9000);
    const fallbackInvNo = `DAL-/${yr}/${mo}/${randSeq}`;
    const invNo = payload.invoice_no ? String(payload.invoice_no).trim() : fallbackInvNo;

    const metaParts = [];
    if (invNo) metaParts.push(`Invoice: ${invNo}`);
    if (refStr) metaParts.push(`UTR: ${refStr}`);
    if (bankStr) metaParts.push(`Bank: ${bankStr}`);
    if (receivedBy) metaParts.push(`Received By: ${receivedBy}`);
    const metaStr = metaParts.length > 0 ? ` [${metaParts.join(" • ")}]` : "";

    const notesBase = payload.notes ? String(payload.notes).trim() : "Payment recorded";
    const fullNotes = notesBase + metaStr;

    const apiPayload = {
      deal_id: Number(payload.deal_id),
      amount: Number(payload.amount),
      payment_type: type,
      payment_mode: mode,
      status: "cleared",
      payment_status: "cleared",
      is_cleared: 1,
      payment_date: payload.payment_date || new Date().toISOString().split("T")[0],
      invoice_no: invNo,
      invoice_number: invNo,
      transaction_reference: refStr,
      reference_no: refStr,
      reference_number: refStr,
      reference: refStr,
      utr: refStr,
      bank_name: bankStr,
      bank: bankStr,
      received_by: receivedBy,
      received_by_name: receivedBy,
      recorded_by: receivedBy,
      notes: fullNotes,
    };

    const response = await api.post("/payments", apiPayload);
    const pid = response?.data?.id || response?.data?.data?.id;
    if (pid) {
      try {
        await api.post(`/payments/${pid}/verify`, { action: "clear" });
      } catch (_) { }
    }
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  /**
   * Verify / Clear or Reject a payment receipt
   * @param {number|string} paymentId
   * @param {string} action - 'clear' or 'reject'
   * @param {string} [rejectionReason]
   */
  verifyPayment: async (paymentId, action = "clear", rejectionReason = "") => {
    const payload = { action };
    if (rejectionReason) payload.rejection_reason = rejectionReason;
    const response = await api.post(`/payments/${paymentId}/verify`, payload);
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  /**
   * Get all payments dynamically from backend 
   * @param {Object} [params]
   */
  /**
   * Refund money & cancel an existing deal
   * @param {number|string} dealId
   * @param {Object} payload
   */
  refundCancelDeal: async (dealId, payload) => {
    const response = await api.post(`/deals/${dealId}/refund-cancel`, payload);
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  approvePriceRevision: async (dealId) => {
    const response = await api.post(`/deals/${dealId}/price-revision/approve`);
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  rejectPriceRevision: async (dealId, reason = "") => {
    const response = await api.post(`/deals/${dealId}/price-revision/reject`, { reason });
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  getPayments: async (params = {}) => {
    const response = await api.get("/payments", { params });
    return response.data;
  },

  approveInvoicePayment: async (paymentId) => {
    const response = await api.post(`/payments/${paymentId}/invoice-approve`);
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },

  rejectInvoicePayment: async (paymentId, reason = "Invoice rejected") => {
    const response = await api.post(`/payments/${paymentId}/invoice-reject`, { reason });
    window.dispatchEvent(new Event("csd_deals_updated"));
    return response.data;
  },
};

export default dealApi;
