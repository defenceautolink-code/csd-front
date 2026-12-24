"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import axios from "axios";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import api from "@/lib/axios";
import dealApi, {
  DELIVERY_STAGE_OPTIONS,
  formatDeliveryStageLabel,
  getDeliveryStageBadgeClass,
} from "@/services/dealApi";
import { userApi } from "@/services/userApi";
import { numberToWords, formatIndianCurrency } from "@/utils/numberToWords";
import Pagination from "@/components/common/Pagination";
import { logActivity } from "@/utils/activityLogger";
import { getAuthenticatedUser, normalizeRole } from "@/utils/auth";
import { printElement } from "@/utils/printElement";
import {
  getLoggedInUserReceivedBy,
  normalizeAccessoriesDiscount,
  parseAccessoriesNumeric,
  hasAccessoriesValue,
  formatAccessoriesDisplay,
  extractApiErrorMessage,
} from "@/utils/followUpOptions";
import CustomLoader from "@/components/common/CustomLoader";
import {
  PRICE_BREAKDOWN_FIELDS,
  EMPTY_PRICE_BREAKDOWN,
  normalizePriceBreakdown,
  sumPriceBreakdown,
  fetchVariantRtoRates,
} from "@/utils/priceBreakdown";
import DateInput from "@/components/common/DateInput";
import { formatDateDDMMYYYY } from "@/utils/dateFormat";

// Helper to generate Invoice Number in exact required format: DAL-/YYYY/MM/XXXX
export const generateInvoiceNumber = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const random4 = Math.floor(1000 + Math.random() * 9000);
  return `DAL-/${year}/${month}/${random4}`;
};

export default function DealsPage() {
  const { showToast } = useToast();

  const [deals, setDeals] = useState([]);
  const [superAdmins, setSuperAdmins] = useState([]);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [isManagerUser, setIsManagerUser] = useState(false);

  useEffect(() => {
    const role = normalizeRole(getAuthenticatedUser()?.role);
    setIsAdminUser(role === "super_admin" || role === "admin");
    setIsManagerUser(role === "sales_manager" || role === "manager");
    userApi.getSuperAdmins().then(setSuperAdmins).catch(() => { });
  }, []);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
  });
  const [isLoading, setIsLoading] = useState(true);

  const currentPage = pagination.current_page || 1;
  const perPage = pagination.per_page || 10;

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState("");
  const [stageFilter, setStageFilter] = useState("All");
  const [paymentFilter, setPaymentFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [queryReady, setQueryReady] = useState(false);

  // Hydrate initial date range from dashboard KPI redirect (?start_date=...&end_date=...)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const urlStart = sp.get("start_date") || sp.get("from_date") || "";
      const urlEnd = sp.get("end_date") || sp.get("to_date") || "";
      if (urlStart) setStartDate(urlStart);
      if (urlEnd) setEndDate(urlEnd);
    }
    setQueryReady(true);
  }, []);

  const [activeActionMenuId, setActiveActionMenuId] = useState(null);

  // Live Database KPI Metrics
  const [metrics, setMetrics] = useState({
    totalDeals: 0,
    totalValue: 0,
    totalCollected: 0,
    pendingBalance: 0,
  });

  // Payment / Add Bill Modal State (Exact same as Invoice Page)
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedDealForPayment, setSelectedDealForPayment] = useState(null);
  const [formInvoiceNo, setFormInvoiceNo] = useState("");
  const [formInvoiceDate, setFormInvoiceDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [formPaymentType, setFormPaymentType] = useState("");
  const [formPaymentMode, setFormPaymentMode] = useState("");
  const [formAmountPaid, setFormAmountPaid] = useState("");
  const [formReceivedBy, setFormReceivedBy] = useState("");
  const [formTransactionRef, setFormTransactionRef] = useState("");
  const [formBankName, setFormBankName] = useState("HDFC Bank");
  const [formRemarks, setFormRemarks] = useState("");
  const [formLineItems, setFormLineItems] = useState([]);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [selectedInvoiceForSingleView, setSelectedInvoiceForSingleView] = useState(null);

  // Update Deal Modal State
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [selectedDealForUpdate, setSelectedDealForUpdate] = useState(null);
  const [updateForm, setUpdateForm] = useState({
    deal_status: "booking_confirmed",
    cash_discount: "0",
    accessories_discount: "0",
    other_discount: "0",
    color: "",
    vin_chassis_number: "",
    engine_number: "",
    registration_number: "",
    expected_delivery_date: "",
    actual_delivery_date: "",
    notes: "",
    price_breakdown: { ...EMPTY_PRICE_BREAKDOWN },
    price_revision_reason: "",
  });
  const [isSubmittingUpdate, setIsSubmittingUpdate] = useState(false);

  // Dedicated Update Deal Discount Modal State (from 3-dots menu)
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [selectedDealForDiscount, setSelectedDealForDiscount] = useState(null);
  const [discountForm, setDiscountForm] = useState({
    cash_discount: "0",
    accessories_discount: "0",
    other_discount: "0",
  });
  const [isSubmittingDiscount, setIsSubmittingDiscount] = useState(false);

  // Dedicated Update Deal Price Modal State (from 3-dots menu)
  const [showPriceModal, setShowPriceModal] = useState(false);
  const [selectedDealForPrice, setSelectedDealForPrice] = useState(null);
  const [priceForm, setPriceForm] = useState({
    price_breakdown: { ...EMPTY_PRICE_BREAKDOWN },
    price_revision_reason: "",
  });
  const [isSubmittingPrice, setIsSubmittingPrice] = useState(false);
  const [priceRtoType, setPriceRtoType] = useState("gujarat_rto");
  const [priceVariantRtoRates, setPriceVariantRtoRates] = useState(null);

  // Inline Discount Quick Edit State (in table cell)
  const [editingDiscountDealId, setEditingDiscountDealId] = useState(null);
  const [inlineDiscountForm, setInlineDiscountForm] = useState({
    cash_discount: "0",
    accessories_discount: "0",
    other_discount: "0",
  });
  const [isSavingInlineDiscount, setIsSavingInlineDiscount] = useState(false);

  // Record View: active vs trash
  const [recordView, setRecordView] = useState("active"); // "active" | "trash"

  // Delete Deal Modal State
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Trash & Restore States
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [forceDeleteTarget, setForceDeleteTarget] = useState(null);
  const [isForceDeleting, setIsForceDeleting] = useState(false);

  // Money Return / Deal Cancellation Modal State
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [selectedDealForRefund, setSelectedDealForRefund] = useState(null);
  const [refundForm, setRefundForm] = useState({
    total_received: 0,
    refund_amount: "0",
    payment_mode: "",
    transaction_reference: "",
    bank_name: "HDFC Bank",
    refund_date: new Date().toISOString().split("T")[0],
    reason: "",
    notes: "",
  });
  const [isSubmittingRefund, setIsSubmittingRefund] = useState(false);
  const [refundSuccessVoucher, setRefundSuccessVoucher] = useState(null);

  const getTodayDate = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  // View Deal / Ledger Modal State
  const [viewDeal, setViewDeal] = useState(null);
  const [isVerifyingPaymentId, setIsVerifyingPaymentId] = useState(null);

  // Print Voucher / Invoice Handler with dedicated print mode class
  const handlePrintVoucherOrInvoice = () => {
    if (typeof window !== "undefined") {
      document.body.classList.add("print-voucher-active");
      const cleanUp = () => {
        document.body.classList.remove("print-voucher-active");
        window.removeEventListener("afterprint", cleanUp);
      };
      window.addEventListener("afterprint", cleanUp);
      setTimeout(cleanUp, 2000);
      window.print();
    }
  };

  // Close 3-dots action menu on outside click
  useEffect(() => {
    const handleOutsideClick = () => setActiveActionMenuId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);

  // Fetch Live KPI Metrics from Backend Analytics API
  const fetchMetrics = async (from = startDate, to = endDate) => {
    try {
      const params = {};
      if (from) params.start_date = from;
      if (to) params.end_date = to;
      const statsRes = await dealApi.getDealStats(params);
      if (statsRes && statsRes.status && statsRes.data) {
        const s = statsRes.data;
        setMetrics({
          totalDeals: Number(s.total_deals) || 0,
          totalValue: Number(s.total_gross_value) || 0,
          totalCollected: Number(s.total_collected) || 0,
          pendingBalance: Number(s.total_pending_balance) || 0,
        });
      }
    } catch (err) {
      console.error("Error fetching deal metrics:", err);
    }
  };

  // Fetch Deals with Server-Side Pagination & Filtering
  const fetchDeals = async (
    page = 1,
    search = searchTerm,
    stage = stageFilter,
    from = startDate,
    to = endDate,
    customPerPage = pagination.per_page || 10,
    viewMode = recordView
  ) => {
    setIsLoading(true);
    try {
      const params = {
        page,
        per_page: customPerPage,
        view: viewMode,
      };
      if (viewMode === "trash") {
        params.trash = 1;
      }

      if (search && search.trim()) {
        params.search = search.trim();
      }

      if (stage && stage !== "All") {
        params.deal_status = stage;
      }

      if (from) {
        params.from_date = from;
      }

      if (to) {
        params.to_date = to;
      }

      const res = await dealApi.getDeals(params);
      if (res && res.status && Array.isArray(res.data)) {
        let list = res.data;

        // Apply payment status client filter if requested
        if (paymentFilter !== "All") {
          list = list.filter((d) => d.payment_status === paymentFilter);
        }

        setDeals(list);

        if (res.pagination) {
          setPagination({
            current_page: Number(res.pagination.current_page) || page,
            last_page: Number(res.pagination.last_page) || 1,
            per_page: Number(res.pagination.per_page) || customPerPage,
            total: Number(res.pagination.total) || list.length,
          });
        }
      }
    } catch (e) {
      console.error("Error loading deals:", e);
      showToast("Error loading deals from server.", "error");
    } finally {
      setIsLoading(false);
    }
  };

  // Debounced auto-fetch on search or filter change
  useEffect(() => {
    if (!queryReady) return;
    fetchMetrics(startDate, endDate);
    const timer = setTimeout(() => {
      fetchDeals(1, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    }, 300);

    return () => clearTimeout(timer);
  }, [queryReady, searchTerm, stageFilter, paymentFilter, startDate, endDate]);

  // Listener for deal events
  useEffect(() => {
    const handleUpdate = () => {
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    };

    window.addEventListener("csd_deals_updated", handleUpdate);
    return () => {
      window.removeEventListener("csd_deals_updated", handleUpdate);
    };
  }, [pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page]);

  // Open Add Bill / Payment Modal
  const handleOpenPayment = (deal) => {
    if (
      String(deal.discount_approval_status || "").toLowerCase() === "pending" ||
      String(deal.deal_status || "").toLowerCase() === "discount_pending"
    ) {
      showToast(
        "Discount approval is pending. Add Bill is disabled until Admin or Sales Manager approves or rejects the discount.",
        "error"
      );
      return;
    }

    const defaultReceivedBy = getLoggedInUserReceivedBy();

    const netVal = Number(deal.net_amount || deal.total_amount || 0);
    const totalPaid = Number(deal.paid_amount ?? deal.total_paid ?? 0);
    const remaining = Math.max(0, netVal - totalPaid);

    // Pick appropriate default payment type
    const invoicesCount = Array.isArray(deal.payments) ? deal.payments.length : 0;
    let defaultType = "Down Payment";
    if (invoicesCount === 0) {
      defaultType = "Booking Amount";
    } else if (remaining > 0) {
      defaultType = "Part Payment";
    } else {
      defaultType = "Down Payment";
    }

    setSelectedDealForPayment(deal);
    setFormInvoiceNo(generateInvoiceNumber());
    setFormInvoiceDate(new Date().toISOString().split("T")[0]);
    setFormPaymentType("");
    setFormPaymentMode("");
    setFormAmountPaid("");
    setFormReceivedBy(defaultReceivedBy || "Accounts");
    setFormTransactionRef("");
    setFormBankName("HDFC Bank");
    setFormRemarks("");
    setFormLineItems([
      {
        desc: `Payment for ${deal.model_variant || "Vehicle"} (${deal.deal_number})`,
        amount: "",
      },
    ]);
    setShowPaymentModal(true);
  };

  // Line item helpers
  const handleAddLineItem = () => {
    setFormLineItems((prev) => [
      ...prev,
      { desc: "", amount: "" },
    ]);
  };

  const handleRemoveLineItem = (index) => {
    if (formLineItems.length <= 1) return;
    setFormLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleLineItemChange = (index, field, value) => {
    const updated = [...formLineItems];
    updated[index][field] = value;
    setFormLineItems(updated);

    const totalFromItems = updated.reduce(
      (sum, item) => sum + (Number(item.amount) || 0),
      0
    );
    if (totalFromItems > 0) {
      setFormAmountPaid(String(totalFromItems));
    }
  };

  // Submit Payment & Save Invoice
  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDealForPayment) return;

    if (!formPaymentType) {
      showToast("Please select Payment Type.", "warning");
      return;
    }

    if (!formPaymentMode) {
      showToast("Please select Payment Mode.", "warning");
      return;
    }

    const amountNum = Number(formAmountPaid) || 0;
    if (amountNum <= 0) {
      showToast("Please enter a valid amount paid for this invoice.", "error");
      return;
    }

    const isCashMode = formPaymentMode === "Cash" || formPaymentMode.toLowerCase().includes("cash");

    if (isCashMode && (!formReceivedBy || !formReceivedBy.trim())) {
      showToast("Please enter the Received By person name.", "warning");
      return;
    }

    if (!isCashMode && !formTransactionRef.trim()) {
      showToast("Please enter the UTR / Transaction Reference number.", "warning");
      return;
    }

    setIsSubmittingPayment(true);
    const finalInvoiceNo = formInvoiceNo || generateInvoiceNumber();

    // Map payment mode into standard slug
    let modeSlug = "upi";
    const lowerMode = formPaymentMode.toLowerCase();
    if (lowerMode.includes("cash")) modeSlug = "cash";
    else if (lowerMode.includes("cheque")) modeSlug = "cheque";
    else if (lowerMode.includes("neft") || lowerMode.includes("rtgs")) modeSlug = "neft_rtgs";
    else modeSlug = "upi";

    // Map payment type into standard slug
    let typeSlug = "part_payment";
    const lowerTitle = formPaymentType.toLowerCase();
    if (lowerTitle.includes("token") || lowerTitle.includes("booking") || lowerTitle.includes("advance")) typeSlug = "token_advance";
    else if (lowerTitle.includes("down") || lowerTitle.includes("margin")) typeSlug = "down_payment";
    else typeSlug = "part_payment";

    const payload = {
      deal_id: Number(selectedDealForPayment.id),
      amount: amountNum,
      payment_type: typeSlug,
      payment_mode: modeSlug,
      payment_date: formInvoiceDate,
      transaction_reference: isCashMode ? "CASH-RECEIPT" : (formTransactionRef || "UTR-VERIFIED"),
      bank_name: isCashMode ? "Cash Counter" : formBankName,
      received_by: isCashMode ? formReceivedBy.trim() : "",
      notes: `${formPaymentType} • ${formRemarks || 'Recorded via Deals Module'}`,
      invoice_no: finalInvoiceNo,
    };

    try {
      const res = await dealApi.addPayment(payload);
      if (res && res.status === false) {
        showToast(res.message || "Failed to record payment.", "error");
        return;
      }
      showToast(res?.message || "Payment & invoice recorded successfully!", "success");
      setShowPaymentModal(false);

      // Render instant preview voucher
      const d = selectedDealForPayment;
      setSelectedInvoiceForSingleView({
        invoiceNo: finalInvoiceNo,
        date: formInvoiceDate,
        time: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
        dealNumber: d.deal_number,
        customerName: d.customer_name,
        mobile: d.customer_phone,
        email: d.customer_email,
        city: d.customer_city,
        vehicle: d.model_variant,
        color: d.color,
        vin: d.vin_chassis_number,
        regNo: d.registration_number,
        installmentTitle: formPaymentType,
        paymentMode: formPaymentMode,
        transactionRef: isCashMode ? "CASH-RECEIPT" : (formTransactionRef || "UTR-VERIFIED"),
        bankName: isCashMode ? "Cash Counter" : formBankName,
        receivedBy: formReceivedBy.trim(),
        amountPaid: amountNum,
        totalDealAmount: d.net_amount || d.total_amount,
        items: formLineItems.map((item) => ({
          desc: item.desc || formPaymentType,
          amount: Number(item.amount) || amountNum,
        })),
        remarks: formRemarks,
        status: "Paid",
        parentDeal: d,
      });

      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    } catch (err) {
      console.error("Payment error:", err);
      showToast(extractApiErrorMessage(err, "Failed to record payment."), "error");
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // Open Update Deal Modal
  const handleOpenUpdateDeal = (deal) => {
    const rawStage = String(deal.raw_status || deal.deal_status || "").trim().toLowerCase();
    const isValidStage = DELIVERY_STAGE_OPTIONS.some((opt) => opt.value === rawStage);
    const safeStage = isValidStage ? rawStage : "";

    setSelectedDealForUpdate(deal);
    setUpdateForm({
      deal_status: safeStage,
      cash_discount: String(deal.cash_discount ?? 0),
      accessories_discount: normalizeAccessoriesDiscount(deal.accessories_discount),
      other_discount: String(deal.other_discount ?? 0),
      color: deal.color || "",
      vin_chassis_number: deal.vin_chassis_number || "",
      engine_number: deal.engine_number || "",
      registration_number: deal.registration_number || "",
      expected_delivery_date: deal.expected_delivery_date ? deal.expected_delivery_date.split("T")[0] : "",
      actual_delivery_date: deal.actual_delivery_date ? deal.actual_delivery_date.split("T")[0] : "",
      notes: "",
      price_breakdown: normalizePriceBreakdown(deal.price_breakdown, deal.total_amount),
      price_revision_reason: "",
    });
    setShowUpdateModal(true);
  };

  // Submit Deal Update (Stage & Vehicle details only)
  const handleUpdateDealSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDealForUpdate) return;

    setIsSubmittingUpdate(true);
    try {
      const { cash_discount, accessories_discount, other_discount, price_breakdown, price_revision_reason, ...stageFields } = updateForm;
      const res = await dealApi.updateDeal(selectedDealForUpdate.id, stageFields);
      showToast(res.message || "Deal details and delivery stage updated!", "success");
      setShowUpdateModal(false);
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    } catch (err) {
      console.error("Update deal error:", err);
      showToast(err.response?.data?.message || "Failed to update deal details.", "error");
    } finally {
      setIsSubmittingUpdate(false);
    }
  };

  // Dedicated Discount Modal Handlers
  const handleOpenDiscountModal = (deal) => {
    setSelectedDealForDiscount(deal);
    setDiscountForm({
      cash_discount: String(deal.cash_discount ?? 0),
      accessories_discount: normalizeAccessoriesDiscount(deal.accessories_discount),
      other_discount: String(deal.other_discount ?? 0),
    });
    setShowDiscountModal(true);
  };

  const handleUpdateDiscountSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDealForDiscount) return;

    const cashDisc = Math.max(0, Number(discountForm.cash_discount) || 0);
    const accDiscStr = normalizeAccessoriesDiscount(discountForm.accessories_discount);
    const accDiscNum = parseAccessoriesNumeric(accDiscStr);
    const otherDisc = Math.max(0, Number(discountForm.other_discount) || 0);
    const totalDisc = Math.round((cashDisc + accDiscNum + otherDisc) * 100) / 100;
    const totalAmt = Number(selectedDealForDiscount.total_amount) || 0;
    const totalPaid = Number(selectedDealForDiscount.total_paid) || 0;

    if (totalDisc > totalAmt) {
      showToast("Total discount cannot exceed total deal amount.", "error");
      return;
    }
    if (!isAdminUser && Math.max(0, totalAmt - totalDisc) < totalPaid) {
      showToast("Net deal amount after discount cannot be less than total paid amount.", "error");
      return;
    }

    setIsSubmittingDiscount(true);
    try {
      const res = await dealApi.updateDeal(selectedDealForDiscount.id, {
        cash_discount: cashDisc,
        accessories_discount: accDiscStr,
        other_discount: otherDisc,
        discount_amount: totalDisc,
      });
      showToast(
        res.message || (isAdminUser ? "Deal discount updated!" : "Discount request sent for approval!"),
        "success"
      );
      setShowDiscountModal(false);
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    } catch (err) {
      console.error("Update discount error:", err);
      showToast(err.response?.data?.message || "Failed to update deal discount.", "error");
    } finally {
      setIsSubmittingDiscount(false);
    }
  };

  const handleOpenPriceModal = async (deal) => {
    setSelectedDealForPrice(deal);
    const normalized = normalizePriceBreakdown(deal.price_breakdown, deal.total_amount);
    setPriceForm({
      price_breakdown: normalized,
      price_revision_reason: "",
    });
    setPriceRtoType("gujarat_rto");
    setPriceVariantRtoRates(null);
    setShowPriceModal(true);

    const rates = await fetchVariantRtoRates({
      variantId: deal.lead?.variant_id || deal.variant_id,
      modelVariant: deal.model_variant,
    });
    if (rates) {
      setPriceVariantRtoRates(rates);
      const currentRto = Number(normalized.rto || 0);
      if (currentRto === rates.bh_rto && rates.bh_rto > 0) setPriceRtoType("bh_rto");
      else if (currentRto === rates.crtm && rates.crtm > 0) setPriceRtoType("crtm");
      else setPriceRtoType("gujarat_rto");
    }
  };

  const handlePriceRtoTypeChange = (nextType) => {
    setPriceRtoType(nextType);
    if (priceVariantRtoRates && priceVariantRtoRates[nextType] !== undefined) {
      const nextVal = Math.max(0, Number(priceVariantRtoRates[nextType]) || 0);
      setPriceForm((prev) => ({
        ...prev,
        price_breakdown: {
          ...(prev.price_breakdown || EMPTY_PRICE_BREAKDOWN),
          rto: nextVal,
        },
      }));
    }
  };

  const handlePriceUpdateSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDealForPrice) return;
    const newTotal = sumPriceBreakdown(priceForm.price_breakdown);
    if (newTotal <= 0) {
      showToast("Total vehicle price must be greater than 0.", "error");
      return;
    }
    setIsSubmittingPrice(true);
    try {
      const res = await dealApi.updateDeal(selectedDealForPrice.id, {
        price_breakdown: priceForm.price_breakdown,
        total_amount: newTotal,
        price_revision_reason: priceForm.price_revision_reason || "Deal price updated",
      });
      showToast(res?.message || "Deal price updated successfully!", "success");
      setShowPriceModal(false);
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    } catch (err) {
      showToast(err.response?.data?.message || "Failed to update deal price.", "error");
    } finally {
      setIsSubmittingPrice(false);
    }
  };

  const handleApprovePriceRevision = async (deal) => {
    try {
      const res = await dealApi.approvePriceRevision(deal.id);
      showToast(res?.message || "Price revision approved!", "success");
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    } catch (err) {
      showToast(err.response?.data?.message || "Failed to approve price revision.", "error");
    }
  };

  const handleRejectPriceRevision = async (deal) => {
    try {
      const res = await dealApi.rejectPriceRevision(deal.id, "Price change rejected");
      showToast(res?.message || "Price revision rejected.", "info");
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    } catch (err) {
      showToast(err.response?.data?.message || "Failed to reject price revision.", "error");
    }
  };

  // Inline Discount Quick Edit Handlers
  const handleStartInlineDiscountEdit = (deal) => {
    if (!isAdminUser && String(deal.discount_approval_status || "").toLowerCase() !== "pending") {
      showToast("Discount can only be edited while Pending Approval.", "error");
      return;
    }
    setEditingDiscountDealId(deal.id);
    setInlineDiscountForm({
      cash_discount: String(deal.cash_discount ?? 0),
      accessories_discount: normalizeAccessoriesDiscount(deal.accessories_discount),
      other_discount: String(deal.other_discount ?? 0),
    });
  };

  const handleSaveInlineDiscountEdit = async (deal) => {
    const cash = Math.max(0, Number(inlineDiscountForm.cash_discount) || 0);
    const accStr = normalizeAccessoriesDiscount(inlineDiscountForm.accessories_discount);
    const accNum = parseAccessoriesNumeric(accStr);
    const hasAcc = hasAccessoriesValue(accStr);
    const other = Math.max(0, Number(inlineDiscountForm.other_discount) || 0);
    const totalDisc = Math.round((cash + accNum + other) * 100) / 100;
    const totalAmt = Number(deal.total_amount) || 0;

    if (totalDisc > totalAmt) {
      showToast("Total discount cannot exceed original deal amount.", "error");
      return;
    }

    setIsSavingInlineDiscount(true);
    try {
      const updRes = await dealApi.updateDeal(deal.id, {
        cash_discount: cash,
        accessories_discount: accStr,
        other_discount: other,
        discount_amount: totalDisc,
      });
      const updatedDiscStatus = String(updRes?.data?.discount_approval_status || "").toLowerCase();
      showToast(
        totalDisc > 0 || hasAcc
          ? updatedDiscStatus === "approved" || isAdminUser
            ? "Discount updated and directly approved!"
            : "Discount updated and sent for approval!"
          : "Discount cleared to ₹0.",
        "success"
      );
      setEditingDiscountDealId(null);
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    } catch (err) {
      console.error("Inline discount update error:", err);
      showToast(err.response?.data?.message || "Failed to update discount.", "error");
    } finally {
      setIsSavingInlineDiscount(false);
    }
  };

  // Delete Deal (Move to Trash)
  const handleDeleteDeal = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await dealApi.deleteDeal(deleteTarget.id);
      showToast(res.message || `Deal #${deleteTarget.deal_number} moved to trash successfully!`, "success");
      setDeleteTarget(null);
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page, recordView);
    } catch (err) {
      console.error("Delete deal error:", err);
      showToast(err.response?.data?.message || "Failed to delete deal.", "error");
    } finally {
      setIsDeleting(false);
    }
  };

  // Restore Deal from Trash
  const handleRestoreDeal = async () => {
    if (!restoreTarget) return;
    setIsRestoring(true);
    try {
      const res = await dealApi.restoreDeal(restoreTarget.id);
      showToast(res.message || `Deal #${restoreTarget.deal_number} restored successfully!`, "success");
      setRestoreTarget(null);
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page, recordView);
    } catch (err) {
      console.error("Restore deal error:", err);
      showToast(err.response?.data?.message || "Failed to restore deal.", "error");
    } finally {
      setIsRestoring(false);
    }
  };

  // Permanently Force Delete Deal
  const handleForceDeleteDeal = async () => {
    if (!forceDeleteTarget) return;
    setIsForceDeleting(true);
    try {
      const res = await dealApi.forceDeleteDeal(forceDeleteTarget.id);
      showToast(res.message || `Deal #${forceDeleteTarget.deal_number} permanently deleted!`, "success");
      setForceDeleteTarget(null);
      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page, recordView);
    } catch (err) {
      console.error("Force delete deal error:", err);
      showToast(err.response?.data?.message || "Failed to permanently delete deal.", "error");
    } finally {
      setIsForceDeleting(false);
    }
  };

  // Verify / Clear Payment in Ledger Modal
  const handleVerifyPayment = async (paymentId) => {
    setIsVerifyingPaymentId(paymentId);
    try {
      const res = await dealApi.verifyPayment(paymentId, "clear");
      showToast(res.message || "Payment verified and cleared successfully!", "success");

      // Update in viewDeal modal
      if (viewDeal && viewDeal.payments) {
        const updatedPayments = viewDeal.payments.map((p) =>
          p.id === paymentId ? { ...p, status: "cleared" } : p
        );
        setViewDeal({ ...viewDeal, payments: updatedPayments });
      }

      fetchMetrics();
      fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
    } catch (err) {
      console.error("Verify payment error:", err);
      showToast(err.response?.data?.message || "Failed to verify payment.", "error");
    } finally {
      setIsVerifyingPaymentId(null);
    }
  };

  // Money Return / Cancel Deal Handlers
  const handleOpenRefundModal = (deal) => {
    const totalPaid = Number(deal.total_paid) || 0;
    setSelectedDealForRefund(deal);
    setRefundForm({
      total_received: totalPaid,
      refund_amount: String(totalPaid),
      payment_mode: "",
      transaction_reference: "",
      bank_name: "HDFC Bank",
      refund_date: new Date().toISOString().split("T")[0],
      reason: "",
      notes: "",
    });
    setShowRefundModal(true);
  };

  const handleRefundAmountChange = (val) => {
    setRefundForm((prev) => ({
      ...prev,
      refund_amount: val,
    }));
  };

  const handleConfirmRefundCancel = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!selectedDealForRefund) return;

    const refundNum = parseFloat(refundForm.refund_amount) || 0;
    const totalPaid = Number(refundForm.total_received) || 0;

    if (refundNum < 0) {
      showToast("Refund amount cannot be negative.", "error");
      return;
    }
    if (refundNum > totalPaid) {
      showToast(`Refund amount cannot exceed total paid amount (₹${formatIndianCurrency(totalPaid)}).`, "error");
      return;
    }

    if (!refundForm.payment_mode) {
      showToast("Please select a refund payment mode.", "error");
      return;
    }

    const isCash = refundForm.payment_mode === "CASH" || refundForm.payment_mode === "Cash";

    setIsSubmittingRefund(true);
    try {
      const payload = {
        refund_amount: refundNum,
        cancellation_fee: 0,
        payment_mode: refundForm.payment_mode,
        transaction_reference: isCash ? "" : refundForm.transaction_reference,
        bank_name: isCash ? "" : refundForm.bank_name,
        reason: refundForm.reason,
        notes: refundForm.notes,
      };

      const res = await dealApi.refundCancelDeal(selectedDealForRefund.id, payload);
      if (res && res.status) {
        showToast(res.message || "Deal cancelled and refund processed successfully.", "success");
        setShowRefundModal(false);
        if (res.data?.voucher) {
          setRefundSuccessVoucher(res.data.voucher);
        }
        // Refresh deals list & KPI statistics
        fetchDeals(pagination.current_page, searchTerm, stageFilter, startDate, endDate, pagination.per_page);
        fetchMetrics();
        window.dispatchEvent(new Event("csd_deals_updated"));
      } else {
        showToast(res?.message || "Failed to process refund.", "error");
      }
    } catch (err) {
      console.error("Error processing deal refund:", err);
      showToast(err.response?.data?.message || "Failed to process refund.", "error");
    } finally {
      setIsSubmittingRefund(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (deals.length === 0) {
      showToast("No deals available to export.", "info");
      return;
    }

    const headers = [
      "Deal ID",
      "Deal Number",
      "Customer Name",
      "Phone",
      "Model Variant",
      "Color",
      "VIN / Chassis",
      "Total Amount",
      "Discount",
      "Net Value",
      "Paid Amount",
      "Balance Pending",
      "Deal Stage",
      "Payment Status",
      "Expected Delivery",
    ];

    const rows = deals.map((d) => [
      `"${d.id}"`,
      `"${d.deal_number}"`,
      `"${d.customer_name}"`,
      `"${d.customer_phone}"`,
      `"${d.model_variant}"`,
      `"${d.color || ""}"`,
      `"${d.vin_chassis_number || ""}"`,
      d.total_amount,
      d.discount_amount,
      d.net_amount,
      d.paid_amount,
      d.balance_amount,
      `"${formatDeliveryStageLabel(d.deal_status)}"`,
      `"${d.payment_status}"`,
      `"${d.expected_delivery_date || ""}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Deals_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Deals report exported successfully!", "success");

    // Log deal export in Activity Logs
    logActivity("Deal", "export", {
      count: deals.length,
      format: "CSV",
    });
  };

  const getStageBadgeClass = (stage) => getDeliveryStageBadgeClass(stage);

  const payAmountNum = parseFloat(formAmountPaid) || 0;

  return (
    <AdminLayout>

      <div className="print-scope-deals page-body">
        {/* Page Breadcrumbs & Header Actions */}
        <div className="page-header-wrapper mb-3 no-print">
          <div>
            <ul className="breadcrumb-custom">
              <li className="breadcrumb-item">
                <Link href="/admin/dashboard">Home</Link>
              </li>
              <li className="breadcrumb-item">
                <Link href="/admin/leads">Inquiries Pipeline</Link>
              </li>
              <li className="breadcrumb-item active">Deals & Bookings</li>
            </ul>
            <h1 className="page-title mt-1 fs-3 fw-bold text-dark">Vehicle Deals & Bookings</h1>
            <p className="text-secondary small mb-0">
              Manage locked deals, vehicle chassis allocations, payment milestones, and delivery schedules.
            </p>
          </div>

          <div className="page-header-actions d-flex align-items-center gap-2 flex-wrap">
            {/* Trash View Toggle Button */}
            <button
              type="button"
              className={`btn ${recordView === "trash" ? "btn-danger text-white shadow-sm" : "btn-outline-custom"} d-flex align-items-center gap-1`}
              onClick={() => {
                const nextView = recordView === "trash" ? "active" : "trash";
                setRecordView(nextView);
                fetchDeals(1, searchTerm, stageFilter, startDate, endDate, pagination.per_page, nextView);
              }}
              title={recordView === "trash" ? "Back to Active Deals" : "View Deleted Deals Archive"}
            >
              <i className={`bi ${recordView === "trash" ? "bi-arrow-left" : "bi-trash text-danger"}`}></i>
              <span>{recordView === "trash" ? "Active Deals" : "Trash"}</span>
            </button>

            <Link href="/admin/leads" className="btn btn-outline-primary d-flex align-items-center gap-1">
              <i className="bi bi-funnel-fill"></i>
              <span>Convert Inquiry</span>
            </Link>
            {isAdminUser && (
              <button
                className="btn btn-outline-custom d-flex align-items-center gap-2"
                onClick={handleExportCSV}
              >
                <i className="bi bi-file-earmark-arrow-down"></i>
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* KPI Stat Cards (Powered by Backend Analytics API) */}
        <div className="row g-3 mb-4">
          <div className="col-xl-3 col-sm-6">
            <div className="card stat-card shadow-sm border-0">
              <div className="stat-card-header">
                <span className="stat-card-title">Total Active Deals</span>
                <div className="stat-icon-box primary">
                  <i className="bi bi-trophy-fill"></i>
                </div>
              </div>
              <div className="stat-card-value">{metrics.totalDeals} Deals</div>
            </div>
          </div>

          <div className="col-xl-3 col-sm-6">
            <div className="card stat-card shadow-sm border-0">
              <div className="stat-card-header">
                <span className="stat-card-title">Total Deal Pipeline</span>
                <div className="stat-icon-box info">
                  <i className="bi bi-currency-rupee"></i>
                </div>
              </div>
              <div className="stat-card-value text-dark">
                ₹{formatIndianCurrency(metrics.totalValue)}
              </div>
            </div>
          </div>

          <div className="col-xl-3 col-sm-6">
            <div className="card stat-card shadow-sm border-0">
              <div className="stat-card-header">
                <span className="stat-card-title">Payments Collected</span>
                <div className="stat-icon-box success">
                  <i className="bi bi-check2-circle"></i>
                </div>
              </div>
              <div className="stat-card-value text-success">
                ₹{formatIndianCurrency(metrics.totalCollected)}
              </div>
            </div>
          </div>

          <div className="col-xl-3 col-sm-6">
            <div className="card stat-card shadow-sm border-0">
              <div className="stat-card-header">
                <span className="stat-card-title">Pending Receivables</span>
                <div className="stat-icon-box warning">
                  <i className="bi bi-clock-history"></i>
                </div>
              </div>
              <div className="stat-card-value text-danger">
                ₹{formatIndianCurrency(metrics.pendingBalance)}
              </div>
            </div>
          </div>
        </div>

        {/* Deals Table Card */}
        <div className="card shadow-sm border-0">
          <div className="card-header bg-white py-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
              <div className="d-flex align-items-center gap-2">
                <h5 className="card-title mb-0 fw-bold">
                  {recordView === "trash" ? (
                    <span className="text-danger d-inline-flex align-items-center gap-2">
                      <i className="bi bi-trash3-fill"></i> Trashed Deals Archive
                    </span>
                  ) : (
                    "Active Vehicle Deals"
                  )}
                </h5>
                <span className="badge bg-success-subtle text-success rounded-pill px-2">
                  {pagination.total || deals.length} Records
                </span>
              </div>

              {/* Filters & Search */}
              <div className="d-flex flex-wrap align-items-center gap-2">
                {/* Stage Filter */}
                <div className="input-group input-group-sm ui-box-minw-185">
                  <span className="input-group-text bg-light text-muted px-2" title="Delivery Stage">
                    <i className="bi bi-truck me-1"></i>
                    <span className="ui-text-fs-11-fw-600">Stage</span>
                  </span>
                  <select
                    className="form-select form-select-sm"
                    value={stageFilter}
                    onChange={(e) => setStageFilter(e.target.value)}
                  >
                    <option value="All">All Stages</option>
                    <option value="booking_confirmed">Booking Confirmed</option>
                    {DELIVERY_STAGE_OPTIONS.map((stage) => (
                      <option key={stage.value} value={stage.value}>
                        {stage.label}
                      </option>
                    ))}
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                {/* Payment Status Filter */}
                <div className="input-group input-group-sm ui-box-minw-225">
                  <span className="input-group-text bg-light text-muted px-2" title="Payment Status">
                    <i className="bi bi-credit-card me-1"></i>
                    <span className="ui-text-fs-11-fw-600">Payment</span>
                  </span>
                  <select
                    className="form-select form-select-sm"
                    value={paymentFilter}
                    onChange={(e) => setPaymentFilter(e.target.value)}
                  >
                    <option value="All">All Payments</option>
                    <option value="Fully Paid">Fully Paid</option>
                    <option value="Partially Paid">Partially Paid</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>

                {/* Booking Date From */}
                <div className="input-group input-group-sm ui-box-minw-200">
                  <span className="input-group-text bg-light text-muted px-2">
                    <i className="bi bi-calendar-event me-1"></i>
                    <span className="ui-text-fs-11-fw-600">From</span>
                  </span>
                  <DateInput
                    
                    className="form-control form-control-sm"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>

                {/* Booking Date To */}
                <div className="input-group input-group-sm ui-box-minw-185">
                  <span className="input-group-text bg-light text-muted px-2">
                    <i className="bi bi-calendar-check me-1"></i>
                    <span className="ui-text-fs-11-fw-600">To</span>
                  </span>
                  <DateInput
                    
                    className="form-control form-control-sm"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>

                {/* Clear Filters Button */}
                {(startDate || endDate || stageFilter !== "All" || paymentFilter !== "All" || searchTerm) && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary px-2 d-flex align-items-center gap-1"
                    onClick={() => {
                      setStartDate("");
                      setEndDate("");
                      setStageFilter("All");
                      setPaymentFilter("All");
                      setSearchTerm("");
                    }}
                    title="Clear Filters"
                  >
                    <i className="bi bi-x-circle"></i>
                    <span>Reset</span>
                  </button>
                )}

                {/* Search */}
                <div className="ui-box-w-200">
                  <div className="input-group input-group-sm">
                    <span className="input-group-text bg-light border-end-0">
                      <i className="bi bi-search text-muted"></i>
                    </span>
                    <input
                      type="text"
                      className="form-control border-start-0"
                      placeholder="Search name, phone, VIN..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                    {searchTerm && (
                      <button
                        className="btn btn-outline-secondary border-start-0"
                        type="button"
                        onClick={() => setSearchTerm("")}
                      >
                        <i className="bi bi-x"></i>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="table-responsive ui-box">
            <table className="table table-custom align-middle mb-0">
              <thead className="border-bottom border-secondary border-opacity-25 text-secondary small text-uppercase">
                <tr>
                  <th className="text-center ui-head-cell-w-50">No</th>
                  <th className="text-center ui-head-cell-w-70">Action</th>
                  <th className="ui-head-cell-w-100">Deal No</th>
                  <th>Customer</th>
                  <th>Vehicle & Spec</th>
                  <th>Deal Financials</th>
                  <th>Discount Status</th>
                  <th>Payment Status</th>
                  <th>Delivery Stage</th>
                  <th>Delivery Date</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan="10" className="text-center py-4 text-muted">
                      <CustomLoader variant="inline" className="me-2" />
                      Loading deals from database...
                    </td>
                  </tr>
                ) : deals.length === 0 ? (
                  <tr>
                    <td colSpan="10" className="text-center py-5 text-muted">
                      <div className="mb-2">
                        <i className="bi bi-trophy fs-1 text-secondary opacity-50"></i>
                      </div>
                      <p className="mb-2 fw-semibold">No active deals found matching your criteria.</p>
                      <Link href="/admin/leads" className="btn btn-sm btn-primary">
                        <i className="bi bi-funnel-fill me-1"></i> Convert Inquirys from Pipeline
                      </Link>
                    </td>
                  </tr>
                ) : (
                  deals.map((deal, index) => {
                    const pctPaid = Math.min(
                      100,
                      Math.round(((deal.paid_amount || 0) / (deal.net_amount || 1)) * 100)
                    );
                    return (
                      <tr key={deal.id}>
                        <td className="text-center">
                          <span className="text-muted small fw-semibold">
                            {(currentPage - 1) * perPage + index + 1}
                          </span>
                        </td>
                        {/* 1. Action First Column with 3-Dots Menu */}
                        <td className="text-center" onClick={(e) => e.stopPropagation()}>
                          <div className="dropdown position-relative d-inline-block">
                            <button
                              type="button"
                              className="btn btn-sm btn-light border rounded-circle shadow-none p-0 d-inline-flex align-items-center justify-content-center ui-btn-size-32-clickable"
                              title="Actions"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveActionMenuId(activeActionMenuId === deal.id ? null : deal.id);
                              }}
                            >
                              <i className="bi bi-three-dots-vertical fs-6 text-dark"></i>
                            </button>

                            {activeActionMenuId === deal.id && (
                              <div
                                className="dropdown-menu show shadow-lg border rounded-3 p-1 position-absolute start-0 text-start ui-box-minw-210-bg"
                                style={{ top: index >= Math.max(1, deals.length - 4) ? "auto" : "100%", bottom: index >= Math.max(1, deals.length - 4) ? "calc(100% + 4px)" : "auto" }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {/* Add Bill (Blocked until discount is Approved or Rejected) */}
                                {deal.balance_amount > 0 &&
                                  deal.deal_status !== "cancelled" &&
                                  String(deal.discount_approval_status || "").toLowerCase() !== "pending" && (
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 rounded-2 fw-semibold text-success deals-btn"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleOpenPayment(deal);
                                      }}
                                    >
                                      <i className="bi bi-plus-circle text-success"></i>
                                      <span>Add Bill</span>
                                    </button>
                                  )}

                                {/* Update Deal, Discount & Stage (Hidden for cancelled deals) */}
                                {recordView !== "trash" && deal.deal_status !== "cancelled" && (
                                  <>
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-dark"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleOpenUpdateDeal(deal);
                                      }}
                                    >
                                      <i className="bi bi-pencil-square text-warning"></i>
                                      <span>Update Deal</span>
                                    </button>
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-dark"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleOpenPriceModal(deal);
                                      }}
                                    >
                                      <i className="bi bi-currency-rupee text-success"></i>
                                      <span>Update Price</span>
                                    </button>
                                    {(isAdminUser ||
                                      (!["delivered", "cancelled"].includes(String(deal.raw_status || deal.deal_status || "").toLowerCase()) &&
                                        ["pending", "none", "rejected", ""].includes(String(deal.discount_approval_status || "none").toLowerCase()))) && (
                                      <button
                                        type="button"
                                        className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-dark"
                                        onClick={() => {
                                          setActiveActionMenuId(null);
                                          handleOpenDiscountModal(deal);
                                        }}
                                      >
                                        <i className="bi bi-tags-fill text-primary"></i>
                                        <span>Update Discount</span>
                                      </button>
                                    )}
                                  </>
                                )}

                                {/* View Voucher & History */}
                                <button
                                  type="button"
                                  className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-dark"
                                  onClick={() => {
                                    setActiveActionMenuId(null);
                                    setViewDeal(deal);
                                  }}
                                >
                                  <i className="bi bi-receipt text-primary"></i>
                                  <span>View Voucher & Ledger</span>
                                </button>

                                {recordView !== "trash" && deal.deal_status !== "cancelled" && (
                                  <button
                                    type="button"
                                    className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-danger fw-semibold deals-btn-2"
                                    onClick={() => {
                                      setActiveActionMenuId(null);
                                      handleOpenRefundModal(deal);
                                    }}
                                  >
                                    <i className="bi bi-arrow-counterclockwise text-danger"></i>
                                    <span>Money Return & Cancel</span>
                                  </button>
                                )}

                                {recordView === "trash" && (
                                  <>
                                    <div className="dropdown-divider my-1"></div>
                                    {/* Restore Deal */}
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-success fw-semibold"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        setRestoreTarget(deal);
                                      }}
                                    >
                                      <i className="bi bi-arrow-counterclockwise text-success"></i>
                                      <span>Restore Deal</span>
                                    </button>

                                    {/* Force Delete Deal */}
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-danger fw-semibold"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        setForceDeleteTarget(deal);
                                      }}
                                    >
                                      <i className="bi bi-trash3-fill text-danger"></i>
                                      <span>Delete Permanently</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 2. Deal ID */}
                        <td>
                          <span className="badge bg-light text-primary border font-monospace px-2 py-1">
                            {deal.deal_number || `#${deal.id}`}
                          </span>
                          {(deal.booking_date || deal.created_at) && (
                            <div className="text-muted ui-text-fs-11 mt-1">
                              <i className="bi bi-calendar-check me-1"></i>
                              {formatDateDDMMYYYY(deal.booking_date || deal.created_at)}
                            </div>
                          )}
                        </td>

                        {/* 3. Customer (Clickable to Lead 360) */}
                        <td>
                          <div>
                            {deal.lead_id || deal.lead?.id ? (
                              <Link
                                href={`/admin/leads/${deal.lead_id || deal.lead?.id}?from=deals`}
                                className="text-primary text-decoration-none fw-bold d-inline-flex align-items-center gap-1 hover-underline"
                                title="Open Inquiry 360 Complete Profile"
                              >
                                {deal.customer_name}
                                <i className="bi bi-box-arrow-up-right text-muted ui-text-fs-10"></i>
                              </Link>
                            ) : (
                              <h6 className="mb-0 text-dark fw-bold">{deal.customer_name}</h6>
                            )}
                            <div className="small text-muted">
                              <i className="bi bi-telephone me-1"></i>
                              {deal.customer_phone || "-"}
                            </div>
                            {deal.customer_city && (
                              <div className="small text-secondary ui-text-fs-11">
                                <i className="bi bi-geo-alt me-1"></i>{deal.customer_city}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 4. Vehicle & Spec */}
                        <td>
                          <div>
                            <div className="fw-semibold text-dark">{deal.model_variant}</div>
                            <div className="small text-muted d-flex align-items-center gap-2 mt-1 flex-wrap">
                              <span className="badge bg-light text-dark border">
                                <i className="bi bi-palette me-1"></i>
                                {deal.color || "Standard"}
                              </span>
                              {deal.vin_chassis_number && (
                                <span className="badge bg-light text-secondary border font-monospace" title="VIN/Chassis">
                                  {deal.vin_chassis_number}
                                </span>
                              )}
                              {deal.has_insurance === "Yes" ? (
                                <span className="badge bg-success-subtle text-success border border-success-subtle" title="Insurance Included">
                                  <i className="bi bi-shield-check me-1"></i>Insurance: Yes
                                </span>
                              ) : (
                                <span className="badge bg-light text-muted border" title="Insurance Not Included">
                                  Insurance: No
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* 5. Deal Financials (Inline Discount Quick Edit) */}
                        <td>
                          {editingDiscountDealId === deal.id ? (
                            <div
                              className="p-2 bg-light border rounded deals-box"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="d-flex justify-content-between align-items-center mb-1">
                                <span className="fw-bold text-dark ui-text-fs-11">
                                  Edit Discount (₹)
                                </span>
                                <span className="text-muted ui-text-fs-10">
                                  Orig: ₹{formatIndianCurrency(deal.total_amount)}
                                </span>
                              </div>
                              <div className="d-flex gap-1 mb-1">
                                {[
                                  { key: "cash_discount", label: "Cash" },
                                  { key: "accessories_discount", label: "Acc" },
                                  { key: "other_discount", label: "Other" },
                                ].map((f) => (
                                  <div className="deals-box-2" key={f.key}>
                                    <label className="text-muted d-block ui-icon-fs-9">
                                      {f.label}
                                    </label>
                                    <input
                                      type={f.key === "accessories_discount" ? "text" : "number"}
                                      min={f.key === "accessories_discount" ? undefined : "0"}
                                      step={f.key === "accessories_discount" ? undefined : "any"}
                                      placeholder={f.key === "accessories_discount" ? "0 or text" : undefined}
                                      className="form-control form-control-sm px-1 py-0 deals-input"
                                      value={inlineDiscountForm[f.key]}
                                      onChange={(e) =>
                                        setInlineDiscountForm({ ...inlineDiscountForm, [f.key]: e.target.value })
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          handleSaveInlineDiscountEdit(deal);
                                        } else if (e.key === "Escape") {
                                          setEditingDiscountDealId(null);
                                        }
                                      }}
                                    />
                                  </div>
                                ))}
                              </div>
                              {(() => {
                                const dSum =
                                  (Number(inlineDiscountForm.cash_discount) || 0) +
                                  parseAccessoriesNumeric(inlineDiscountForm.accessories_discount) +
                                  (Number(inlineDiscountForm.other_discount) || 0);
                                const netPrev = Math.max(0, (Number(deal.total_amount) || 0) - dSum);
                                return (
                                  <div className="d-flex justify-content-between align-items-center mt-1">
                                    <span className="fw-bold text-primary ui-text-fs-11">
                                      Net: ₹{formatIndianCurrency(netPrev)}
                                    </span>
                                    <div className="d-flex gap-1">
                                      <button
                                        type="button"
                                        className="btn btn-success btn-sm px-2 py-0 deals-btn-3"
                                        disabled={isSavingInlineDiscount}
                                        onClick={() => handleSaveInlineDiscountEdit(deal)}
                                      >
                                        {isSavingInlineDiscount ? "..." : "Save"}
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-outline-secondary btn-sm px-1 py-0 deals-btn-3"
                                        disabled={isSavingInlineDiscount}
                                        onClick={() => setEditingDiscountDealId(null)}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>
                          ) : (
                            <div>
                              <div className="d-flex align-items-center gap-1">
                                <span className="fw-bold text-dark fs-6">
                                  ₹{formatIndianCurrency(deal.net_amount)}
                                </span>
                                {recordView !== "trash" &&
                                  deal.deal_status !== "cancelled" &&
                                  String(deal.discount_approval_status || "").toLowerCase() === "pending" && (
                                    <button
                                      type="button"
                                      className="btn btn-link btn-sm p-0 text-primary ms-1 deals-btn-4"
                                      title="Edit Cash / Accessories / Other Discount"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStartInlineDiscountEdit(deal);
                                      }}
                                    >
                                      <i className="bi bi-pencil-square"></i>
                                    </button>
                                  )}
                              </div>
                              {(deal.discount_amount > 0 || hasAccessoriesValue(deal.accessories_discount)) &&
                                String(deal.discount_approval_status || "").toLowerCase() !== "rejected" && (
                                  <div
                                    className={`small text-success ui-text-fs-11 ${recordView !== "trash" && deal.deal_status !== "cancelled" && (isAdminUser || String(deal.discount_approval_status || "").toLowerCase() === "pending") ? "ui-box-clickable" : "ui-text"}`}
                                    title={
                                      isAdminUser || String(deal.discount_approval_status || "").toLowerCase() === "pending"
                                        ? "Click to edit discount"
                                        : undefined
                                    }
                                    onClick={(e) => {
                                      if (
                                        recordView !== "trash" &&
                                        deal.deal_status !== "cancelled" &&
                                        (isAdminUser || String(deal.discount_approval_status || "").toLowerCase() === "pending")
                                      ) {
                                        e.stopPropagation();
                                        handleStartInlineDiscountEdit(deal);
                                      }
                                    }}
                                  >
                                    Incl. ₹{formatIndianCurrency(deal.discount_amount)} disc.
                                    {(deal.cash_discount > 0 || hasAccessoriesValue(deal.accessories_discount) || deal.other_discount > 0) && (
                                      <div className="text-muted ui-text-fs-10">
                                        Cash: ₹{formatIndianCurrency(deal.cash_discount || 0)} • Acc: {formatAccessoriesDisplay(deal.accessories_discount)} • Other: ₹{formatIndianCurrency(deal.other_discount || 0)}
                                      </div>
                                    )}
                                  </div>
                                )}
                            </div>
                          )}
                        </td>

                        {/* 6. Discount Status (Separated from Delivery Stage) */}
                        <td>
                          {(() => {
                            const dStatus = String(deal.discount_approval_status || "none").toLowerCase();
                            const approvalStage = String(deal.latest_discount_approval?.approval_stage || "").toLowerCase();
                            if (dStatus === "pending") {
                              const stageLabel =
                                approvalStage === "manager_pending"
                                  ? "Pending Manager"
                                  : approvalStage === "admin_pending"
                                  ? "Pending Admin"
                                  : "Pending Approval";
                              return (
                                <div>
                                  <span className="badge bg-warning text-dark px-2 py-1">
                                    {stageLabel}
                                  </span>
                                  <div className="text-muted mt-1 ui-text-fs-10">
                                    Add Bill locked
                                  </div>
                                </div>
                              );
                            }
                            if (dStatus === "approved") {
                              return (
                                <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">
                                  Approved
                                </span>
                              );
                            }
                            if (dStatus === "rejected") {
                              return (
                                <div>
                                  <span className="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1">
                                    Rejected
                                  </span>
                                  <div className="text-muted mt-1 ui-text-fs-10">
                                    Original Price
                                  </div>
                                </div>
                              );
                            }
                            return (
                              <span className="badge bg-light text-muted border px-2 py-1">
                                No Discount
                              </span>
                            );
                          })()}
                          {(() => {
                            const prStatus = String(deal.price_revision_status || "none").toLowerCase();
                            if (prStatus === "approved") {
                              return (
                                <div className="mt-1">
                                  <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 ui-text-fs-10">
                                    Price Edit: Approved
                                  </span>
                                  <div className="text-muted mt-1 ui-text-fs-10">
                                    {deal.price_revision_reason || "Approved by Super Admin"}
                                  </div>
                                </div>
                              );
                            }
                            if (prStatus === "rejected") {
                              return (
                                <div className="mt-1">
                                  <span className="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1 ui-text-fs-10">
                                    Price Edit: Rejected
                                  </span>
                                  <div className="text-muted mt-1 ui-text-fs-10">
                                    {deal.price_revision_reason || "Rejected"}
                                  </div>
                                </div>
                              );
                            }
                            if (prStatus !== "manager_pending" && prStatus !== "admin_pending") return null;
                            if (isAdminUser && prStatus === "manager_pending") return null;
                            const reqTotal = Number(deal.pending_price_breakdown?.total_amount || 0);
                            return (
                              <div className="mt-1 p-1 rounded border bg-warning-subtle ui-text-fs-10">
                                <div className="fw-bold text-dark">
                                  {prStatus === "manager_pending" ? "Price Edit: Manager Pending" : "Price Edit: Admin Pending"}
                                </div>
                                {reqTotal > 0 && (
                                  <div className="text-primary fw-semibold">
                                    New: ₹{formatIndianCurrency(reqTotal)}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* 6. Payment Status & Progress */}
                        <td>
                          <div className="ui-box-maxw-170">
                            <div className="d-flex justify-content-between align-items-center small mb-1">
                              <span className="fw-semibold text-success ui-text-fs-11">
                                Paid: ₹{formatIndianCurrency(deal.paid_amount || 0)}
                              </span>
                              <span className="fw-semibold text-danger ui-text-fs-11">
                                Due: ₹{formatIndianCurrency(deal.balance_amount || 0)}
                              </span>
                            </div>
                            <div className="progress ui-box-h-5">
                              <div
                                className={`progress-bar ${pctPaid === 100 ? "bg-success" : "bg-warning"}`}
                                role="progressbar"
                                style={{ width: `${pctPaid}%` }}
                                aria-valuenow={pctPaid}
                                aria-valuemin="0"
                                aria-valuemax="100"
                              ></div>
                            </div>
                            <div className="d-flex justify-content-between align-items-center mt-1">
                              <span
                                className={`badge ${deal.payment_status === "Fully Paid"
                                  ? "bg-success text-white"
                                  : "bg-warning text-dark"
                                  } px-2 py-0.5 ui-text-fs-10`}
                              >
                                {deal.payment_status}
                              </span>
                              <span className="text-muted ui-text-fs-10">
                                {pctPaid}%
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 7. Delivery Stage */}
                        <td>
                          <span className={`badge px-2 py-1 ${getStageBadgeClass(deal.deal_status)}`}>
                            {formatDeliveryStageLabel(deal.deal_status)}
                          </span>
                        </td>

                        {/* 8. Delivery Date */}
                        <td>
                          <span className="small text-dark fw-semibold">
                            <i className="bi bi-calendar-event text-primary me-1"></i>
                            {deal.expected_delivery_date
                              ? formatDateDDMMYYYY(deal.expected_delivery_date)
                              : "Pending"}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Server-Side Pagination Controls */}
          {!isLoading && pagination.total > 0 && (
            <Pagination
              currentPage={pagination.current_page || 1}
              lastPage={pagination.last_page || 1}
              total={pagination.total || deals.length}
              perPage={pagination.per_page || 10}
              onPageChange={(page) => fetchDeals(page, searchTerm, stageFilter, startDate, endDate, pagination.per_page)}
              onPerPageChange={(newPerPage) => {
                setPagination((prev) => ({ ...prev, per_page: newPerPage }));
                fetchDeals(1, searchTerm, stageFilter, startDate, endDate, newPerPage);
              }}
              perPageOptions={[10, 20, 50, 100]}
              itemName="deals"
            />
          )}
        </div>
      </div>

      {/* ===================================================================
            MODAL 1: GENERATE TAX INVOICE & RECORD PAYMENT (ADD BILL)
            =================================================================== */}
      {showPaymentModal && selectedDealForPayment && (
        <div
          className="modal fade show d-block ui-box-bg-3"
          tabIndex="-1"
        >
          <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
            <form
              onSubmit={handlePaymentSubmit}
              className="modal-content border-0 shadow-lg ui-box-4"
            >
              {/* Header */}
              <div
                className="modal-header px-4 py-3 ui-box-bg-color-3"
              >
                <div className="d-flex align-items-center gap-2">
                  <i className="bi bi-receipt fs-4 text-warning"></i>
                  <div>
                    <h5 className="modal-title fw-bold text-white mb-0">
                      Generate Tax Invoice & Record Payment
                    </h5>
                    <span className="small ui-text-color">
                      Links directly to Vehicle Deals & Bookings Database
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowPaymentModal(false)}
                ></button>
              </div>

              {/* Body */}
              <div className="modal-body px-4 py-3">
                {/* Deal Selector (Locked for this deal) */}
                <div className="mb-3">
                  <div className="d-flex align-items-center justify-content-between mb-1">
                    <label className="form-label fw-bold text-dark small mb-0">
                      Select Vehicle Deal <span className="text-danger">*</span>
                    </label>
                    <span className="badge bg-secondary-subtle text-secondary small fw-normal">
                      <i className="bi bi-lock-fill me-1"></i>Deal Locked
                    </span>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-white">
                      <i className="bi bi-lock-fill text-muted"></i>
                    </span>
                    <input
                      type="text"
                      className="form-control bg-light text-muted"
                      value={`${selectedDealForPayment.customer_name} (${selectedDealForPayment.deal_number})`}
                      disabled
                      readOnly
                    />
                  </div>
                </div>

                {/* Top Bar: Invoice Number & Date */}
                <div className="row g-2 mb-3">
                  <div className="col-12 col-md-6">
                    <label className="form-label small mb-1 fw-bold text-dark">
                      Invoice Number (DAL-/)
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm font-monospace fw-bold bg-light"
                      value={formInvoiceNo}
                      readOnly
                    />
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label small mb-1 fw-bold text-dark">
                      Invoice Date <span className="text-danger">*</span>
                    </label>
                    <DateInput
                      
                      className="form-control form-control-sm"
                      value={formInvoiceDate}
                      onChange={(e) => setFormInvoiceDate(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {/* Customer & Vehicle Info Snapshot */}
                <div className="p-3 bg-light rounded border mb-3">
                  <div className="d-flex align-items-center justify-content-between border-bottom pb-2 mb-2">
                    <span className="fw-bold text-dark small">
                      <i className="bi bi-info-circle-fill text-primary me-1"></i>
                      Selected Deal Particulars ({selectedDealForPayment.deal_number})
                    </span>
                    <span className="badge bg-primary text-white text-capitalize">
                      Stage: {selectedDealForPayment.deal_status?.replace(/_/g, " ") || "Booking Confirmed"}
                    </span>
                  </div>

                  <div className="row g-2">
                    <div className="col-12 col-md-4">
                      <label className="form-label small mb-0 text-muted">Customer Name</label>
                      <div className="fw-bold text-dark">{selectedDealForPayment.customer_name}</div>
                    </div>
                    <div className="col-12 col-md-4">
                      <label className="form-label small mb-0 text-muted">Customer Phone</label>
                      <div className="fw-semibold text-dark">{selectedDealForPayment.customer_phone || "-"}</div>
                    </div>
                    <div className="col-12 col-md-4">
                      <label className="form-label small mb-0 text-muted">City & State</label>
                      <div className="small text-dark">{selectedDealForPayment.customer_city || "Gujarat"}</div>
                    </div>
                    <div className="col-12 col-md-6 mt-2">
                      <label className="form-label small mb-0 text-muted">Vehicle Model & Variant</label>
                      <div className="fw-bold text-primary">{selectedDealForPayment.model_variant}</div>
                    </div>
                    <div className="col-12 col-md-3 mt-2">
                      <label className="form-label small mb-0 text-muted">Color</label>
                      <div className="text-dark fw-semibold">{selectedDealForPayment.color || "Standard"}</div>
                    </div>
                    <div className="col-12 col-md-3 mt-2">
                      <label className="form-label small mb-0 text-muted">Insurance</label>
                      <div>
                        {selectedDealForPayment.has_insurance === "Yes" ? (
                          <span className="badge bg-success-subtle text-success">Insurance: Yes</span>
                        ) : (
                          <span className="badge bg-secondary-subtle text-muted">Insurance: No</span>
                        )}
                      </div>
                    </div>
                    <div className="col-12 col-md-4 mt-2">
                      <label className="form-label small mb-0 text-muted">Total Deal Net Amount</label>
                      <div className="fw-bold text-dark">
                        ₹{formatIndianCurrency(selectedDealForPayment.net_amount || selectedDealForPayment.total_amount)}
                      </div>
                    </div>
                    <div className="col-12 col-md-4 mt-2">
                      <label className="form-label small mb-0 text-muted">Already Paid</label>
                      <div className="fw-bold text-success">
                        ₹{formatIndianCurrency(selectedDealForPayment.paid_amount || selectedDealForPayment.total_paid || 0)}
                      </div>
                    </div>
                    <div className="col-12 col-md-4 mt-2">
                      <label className="form-label small mb-0 text-muted">Balance Due</label>
                      <div className="fw-bold text-danger">
                        ₹{formatIndianCurrency(selectedDealForPayment.balance_amount || 0)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Payment Details */}
                <div className="row g-2 mb-3">
                  <div className="col-12 col-md-6">
                    <label className="form-label small mb-1 fw-bold text-dark">
                      Payment Type <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      required
                      value={formPaymentType}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormPaymentType(val);
                        setFormLineItems((prev) =>
                          prev.map((item, idx) =>
                            idx === 0
                              ? {
                                ...item,
                                desc: val
                                  ? `${val} for ${selectedDealForPayment.model_variant || "Vehicle"} (${selectedDealForPayment.deal_number})`
                                  : `Payment for ${selectedDealForPayment.model_variant || "Vehicle"} (${selectedDealForPayment.deal_number})`,
                              }
                              : item
                          )
                        );
                        setFormRemarks(
                          val
                            ? `${val} payment for Deal ${selectedDealForPayment.deal_number} - Customer: ${selectedDealForPayment.customer_name}`
                            : ""
                        );
                      }}
                    >
                      <option value="">Select Payment Type</option>
                      <option value="Down Payment">Down Payment</option>
                      <option value="Booking Amount">Booking Amount</option>
                      <option value="Part Payment">Part Payment</option>
                    </select>
                  </div>

                  <div className="col-12 col-md-6">
                    <label className="form-label small mb-1 fw-bold text-dark">
                      Amount Paid (₹) <span className="text-danger">*</span>
                      <span className="text-muted fw-normal ms-1">
                        (Due: ₹{formatIndianCurrency(selectedDealForPayment.balance_amount || 0)})
                      </span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      placeholder="Enter amount"
                      className="form-control form-control-sm fw-bold text-success"
                      value={formAmountPaid}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormAmountPaid(val);
                        setFormLineItems((prev) =>
                          prev.map((item, idx) =>
                            idx === 0
                              ? { ...item, amount: val }
                              : item
                          )
                        );
                      }}
                      required
                    />
                  </div>

                  <div className="col-12 col-md-6">
                    <label className="form-label small mb-1 fw-bold text-dark">
                      Payment Mode <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      required
                      value={formPaymentMode}
                      onChange={(e) => {
                        const nextMode = e.target.value;
                        setFormPaymentMode(nextMode);
                        if (nextMode === "Cash" && !formReceivedBy.trim()) {
                          setFormReceivedBy(getLoggedInUserReceivedBy() || "Accounts");
                        }
                      }}
                    >
                      <option value="">Select Payment Mode</option>
                      <option value="UPI / GPay">UPI / GPay / QR</option>
                      <option value="NEFT / RTGS">NEFT / RTGS Bank Transfer</option>
                      <option value="Cheque / DD">Cheque / Demand Draft</option>
                      <option value="Cash">Cash</option>
                    </select>
                  </div>

                  {formPaymentMode === "Cash" && (
                    <div className="col-12 col-md-6">
                      <label className="form-label small mb-1 fw-bold text-dark">
                        Received By (Person Name) <span className="text-danger">*</span>
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={formReceivedBy}
                        onChange={(e) => setFormReceivedBy(e.target.value)}
                        required
                      >
                        <option value="">Select Super Admin</option>
                        {superAdmins.map((admin) => {
                          const displayName = admin.name || admin.full_name || admin.username || `Admin #${admin.id}`;
                          return (
                            <option key={admin.id} value={displayName}>
                              {displayName}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  {formPaymentMode && formPaymentMode !== "Cash" && (
                    <>
                      <div className="col-12 col-md-6">
                        <label className="form-label small mb-1 fw-bold text-dark">
                          UTR / Transaction Reference <span className="text-danger">*</span>
                        </label>
                        <input
                          type="text"
                          className="form-control form-control-sm font-monospace"
                          placeholder="e.g. UTR192837482"
                          value={formTransactionRef}
                          onChange={(e) => setFormTransactionRef(e.target.value)}
                          required
                        />
                      </div>

                      <div className="col-12">
                        <label className="form-label small mb-1 fw-bold text-dark">Bank Name</label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="e.g. HDFC Bank, SBI"
                          value={formBankName}
                          onChange={(e) => setFormBankName(e.target.value)}
                        />
                      </div>
                    </>
                  )}

                  {formPaymentMode === "Cash" && (
                    <div className="col-12">
                      <div className="p-2 px-3 bg-light border border-success-subtle rounded d-flex align-items-center gap-2 text-success small">
                        <i className="bi bi-cash-stack fs-5 text-success"></i>
                        <div>
                          <strong>Cash Receipt Mode:</strong> Direct counter cash collection. Received by: <strong>{formReceivedBy || "Accounts"}</strong>.
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Remarks / Internal Notes */}
                <div className="mb-3">
                  <label className="form-label small fw-bold text-dark mb-1">
                    Remarks / Internal Notes
                  </label>
                  <textarea
                    className="form-control form-control-sm"
                    rows="2"
                    placeholder="Add payment notes or remarks..."
                    value={formRemarks}
                    onChange={(e) => setFormRemarks(e.target.value)}
                  ></textarea>
                </div>

                {/* Line Items Table */}
                <div className="mb-3">
                  <div className="d-flex align-items-center justify-content-between mb-1">
                    <label className="form-label small fw-bold text-dark mb-0">Invoice Item Details</label>
                    <button
                      type="button"
                      className="btn btn-sm btn-link p-0 text-primary small text-decoration-none"
                      onClick={handleAddLineItem}
                    >
                      <i className="bi bi-plus-circle me-1"></i>Add Item
                    </button>
                  </div>

                  <div className="table-responsive border rounded">
                    <table className="table table-sm table-bordered align-middle mb-0">
                      <thead className="table-light small">
                        <tr>
                          <th>Description</th>
                          <th className="ui-head-cell-w-160">Amount (₹)</th>
                          <th className="ui-head-cell-w-35"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {formLineItems.map((item, idx) => (
                          <tr key={idx}>
                            <td>
                              <input
                                type="text"
                                className="form-control form-control-sm"
                                value={item.desc}
                                onChange={(e) => handleLineItemChange(idx, "desc", e.target.value)}
                                required
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                className="form-control form-control-sm fw-bold text-success"
                                value={item.amount}
                                onChange={(e) => handleLineItemChange(idx, "amount", e.target.value)}
                              />
                            </td>
                            <td className="text-center">
                              {formLineItems.length > 1 && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-link text-danger p-0"
                                  onClick={() => handleRemoveLineItem(idx)}
                                >
                                  <i className="bi bi-trash"></i>
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="modal-footer px-4 py-3 bg-light d-flex justify-content-between">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setShowPaymentModal(false)}
                  disabled={isSubmittingPayment}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="btn text-white px-4 fw-bold shadow d-flex align-items-center gap-2 ui-btn-bg-bordered"
                  disabled={isSubmittingPayment}
                >
                  {isSubmittingPayment ? (
                    <>
                      <CustomLoader variant="inline" />
                      <span>Saving to Database...</span>
                    </>
                  ) : (
                    <>
                      <i className="bi bi-check2-circle fs-5"></i>
                      <span>Generate & Save Invoice</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
            MODAL 2: UPDATE DEAL STAGE & DETAILS
            =================================================================== */}
      {showUpdateModal && selectedDealForUpdate && (
        <div className="modal-backdrop-custom">
          <div
            className="modal-dialog-custom deals-box-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header-custom d-flex justify-content-between align-items-center">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-pencil-square text-warning fs-5"></i>
                <h5 className="modal-title-custom text-white mb-0 fw-bold">
                  Update Deal & Delivery Stage
                </h5>
              </div>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => setShowUpdateModal(false)}
              ></button>
            </div>

            <form onSubmit={handleUpdateDealSubmit}>
              <div className="modal-body-custom py-3">
                {/* Deal Header */}
                <div className="p-3 mb-3 bg-light rounded border d-flex justify-content-between align-items-center">
                  <div>
                    <span className="small text-muted text-uppercase fw-bold">Deal Reference</span>
                    <h6 className="mb-0 text-dark fw-bold">{selectedDealForUpdate.deal_number}</h6>
                    <div className="small text-muted">{selectedDealForUpdate.customer_name} ({selectedDealForUpdate.model_variant})</div>
                  </div>
                </div>

                <div className="row g-3">
                  {/* Deal Status / Delivery Stage */}
                  <div className="col-md-6">
                    <label className="form-label text-dark fw-bold small mb-1">
                      Delivery Stage <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select"
                      value={updateForm.deal_status}
                      onChange={(e) => setUpdateForm({ ...updateForm, deal_status: e.target.value })}
                      required
                    >
                      <option value="">-- Select Delivery Stage --</option>
                      {DELIVERY_STAGE_OPTIONS.map((stage) => (
                        <option key={stage.value} value={stage.value}>
                          {stage.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Color */}
                  <div className="col-md-6">
                    <label className="form-label text-dark fw-bold small mb-1">Vehicle Color</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Polar White, Phantom Black"
                      value={updateForm.color}
                      onChange={(e) => setUpdateForm({ ...updateForm, color: e.target.value })}
                    />
                  </div>

                  {/* VIN / Chassis Number */}
                  <div className="col-md-6">
                    <label className="form-label text-dark fw-bold small mb-1">VIN / Chassis Number</label>
                    <input
                      type="text"
                      className="form-control font-monospace"
                      placeholder="e.g. MALBA81CLNM123456"
                      value={updateForm.vin_chassis_number}
                      onChange={(e) => setUpdateForm({ ...updateForm, vin_chassis_number: e.target.value })}
                    />
                  </div>

                  {/* Expected Delivery Date */}
                  <div className="col-md-6">
                    <label className="form-label text-dark fw-bold small mb-1">Expected Delivery Date</label>
                    <DateInput
                      
                      className="form-control"
                      min={getTodayDate()}
                      onClick={(e) => {
                        try {
                          e.target.showPicker?.();
                        } catch (err) { }
                      }}
                      value={updateForm.expected_delivery_date}
                      onChange={(e) => {
                        const val = e.target.value;
                        const today = getTodayDate();
                        if (val && val < today) {
                          setUpdateForm({ ...updateForm, expected_delivery_date: today });
                          return;
                        }
                        setUpdateForm({ ...updateForm, expected_delivery_date: val });
                      }}
                    />
                  </div>

                  {/* Engine Number */}
                  <div className="col-md-6">
                    <label className="form-label text-dark fw-bold small mb-1">Engine Number</label>
                    <input
                      type="text"
                      className="form-control font-monospace"
                      placeholder="e.g. K15C123456"
                      value={updateForm.engine_number}
                      onChange={(e) => setUpdateForm({ ...updateForm, engine_number: e.target.value })}
                    />
                  </div>

                  {/* Registration Number */}
                  <div className="col-md-6">
                    <label className="form-label text-dark fw-bold small mb-1">Registration / RTO No.</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. GJ-01-AB-1234"
                      value={updateForm.registration_number}
                      onChange={(e) => setUpdateForm({ ...updateForm, registration_number: e.target.value })}
                    />
                  </div>

                  {/* Notes */}
                  <div className="col-12">
                    <label className="form-label text-dark fw-bold small mb-1">Deal Notes / Remarks</label>
                    <textarea
                      className="form-control"
                      rows="2"
                      placeholder="Enter any notes or special requirements..."
                      value={updateForm.notes}
                      onChange={(e) => setUpdateForm({ ...updateForm, notes: e.target.value })}
                    ></textarea>
                  </div>

                </div>
              </div>

              <div className="modal-footer-custom d-flex justify-content-end gap-2 pt-3">
                <button
                  type="button"
                  className="btn btn-outline-custom"
                  onClick={() => setShowUpdateModal(false)}
                  disabled={isSubmittingUpdate}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary d-inline-flex align-items-center gap-1"
                  disabled={isSubmittingUpdate}
                >
                  {isSubmittingUpdate ? <CustomLoader variant="inline" /> : <i className="bi bi-check-circle"></i>}
                  <span>{isSubmittingUpdate ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
            MODAL 2B: DEDICATED UPDATE DEAL PRICE (From 3-Dots Menu)
            =================================================================== */}
      {/* ===================================================================
            MODAL 2A: DEDICATED UPDATE DEAL DISCOUNT (From 3-Dots Menu)
            =================================================================== */}
      {showDiscountModal && selectedDealForDiscount && (
        <div className="modal-backdrop-custom">
          <div className="modal-content-custom modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-custom">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-tags-fill text-primary fs-5"></i>
                <h5 className="mb-0 fw-bold">Update Deal Discount</h5>
              </div>
              <button
                type="button"
                className="btn-close-custom"
                onClick={() => setShowDiscountModal(false)}
              >
                <i className="bi bi-x-lg"></i>
              </button>
            </div>

            <form onSubmit={handleUpdateDiscountSubmit}>
              <div className="modal-body-custom py-3">
                <div className="p-3 mb-3 bg-light rounded border d-flex justify-content-between align-items-center flex-wrap gap-2">
                  <div>
                    <span className="small text-muted text-uppercase fw-bold">Deal Reference</span>
                    <h6 className="mb-0 text-dark fw-bold">{selectedDealForDiscount.deal_number}</h6>
                    <div className="small text-muted">
                      {selectedDealForDiscount.customer_name} ({selectedDealForDiscount.model_variant})
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="small text-muted">
                      Original Total: <strong>₹{formatIndianCurrency(selectedDealForDiscount.total_amount || 0)}</strong>
                    </div>
                    <div className="small text-muted">
                      Already Paid: <strong>₹{formatIndianCurrency(selectedDealForDiscount.total_paid || 0)}</strong>
                    </div>
                  </div>
                </div>

                <div className="row g-3">
                  <div className="col-md-4">
                    <label className="form-label text-dark fw-semibold small mb-1">Cash Discount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="form-control"
                      value={discountForm.cash_discount}
                      onChange={(e) => setDiscountForm({ ...discountForm, cash_discount: e.target.value })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label text-dark fw-semibold small mb-1">Accessories Discount (₹)</label>
                    <input
                      type="text"
                      placeholder="0 or e.g. Seat Cover"
                      className="form-control"
                      value={discountForm.accessories_discount}
                      onChange={(e) => setDiscountForm({ ...discountForm, accessories_discount: e.target.value })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label text-dark fw-semibold small mb-1">Other Discount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="form-control"
                      value={discountForm.other_discount}
                      onChange={(e) => setDiscountForm({ ...discountForm, other_discount: e.target.value })}
                    />
                  </div>
                </div>

                {(() => {
                  const totalD =
                    (Number(discountForm.cash_discount) || 0) +
                    parseAccessoriesNumeric(discountForm.accessories_discount) +
                    (Number(discountForm.other_discount) || 0);
                  const netPreview = Math.max(0, (Number(selectedDealForDiscount.total_amount) || 0) - totalD);
                  return (
                    <div className="d-flex justify-content-between align-items-center mt-3 p-2 px-3 bg-light rounded border small">
                      <span className="text-muted">
                        Total Discount: <strong className="text-danger">₹{formatIndianCurrency(totalD)}</strong>
                      </span>
                      <span className="text-dark">
                        Net Deal Value: <strong className="text-success">₹{formatIndianCurrency(netPreview)}</strong>
                      </span>
                    </div>
                  );
                })()}

                <div className="text-muted mt-2 ui-text-fs-11">
                  {isAdminUser
                    ? "Direct Admin Approval: Discount changes will be approved immediately with no approval request."
                    : "Submitting discount sends an approval request to Sales Manager / Super Admin."}
                </div>
              </div>

              <div className="modal-footer-custom d-flex justify-content-end gap-2 pt-3">
                <button
                  type="button"
                  className="btn btn-outline-custom"
                  onClick={() => setShowDiscountModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmittingDiscount}>
                  {isSubmittingDiscount ? <CustomLoader variant="inline" className="me-1" /> : <i className="bi bi-check-circle me-1"></i>}
                  {isSubmittingDiscount ? "Saving..." : (isAdminUser ? "Save Discount" : "Send Discount Request")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPriceModal && selectedDealForPrice && (
        <div className="modal-backdrop-custom">
          <div className="modal-dialog-custom modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-custom">
              <h5 className="modal-title-custom text-white mb-0">
                <i className="bi bi-currency-rupee me-2"></i>
                Update Deal Price
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => setShowPriceModal(false)}
              ></button>
            </div>

            <form onSubmit={handlePriceUpdateSubmit}>
              <div className="modal-body-custom deals-box-2">
                <div className="p-3 bg-light border rounded mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
                  <div>
                    <div className="fw-bold text-dark">{selectedDealForPrice.customer_name}</div>
                    <small className="text-muted">
                      {selectedDealForPrice.deal_number} • {selectedDealForPrice.model_variant}
                    </small>
                  </div>
                  <div className="text-end">
                    <div className="small text-muted">
                      Current Total: <strong>₹{formatIndianCurrency(selectedDealForPrice.total_amount || 0)}</strong>
                    </div>
                    <div className="fw-bold text-primary">
                      New Total: ₹{formatIndianCurrency(sumPriceBreakdown(priceForm.price_breakdown))}
                    </div>
                  </div>
                </div>

                <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                  <span className="fw-bold text-dark small">Vehicle Price Breakup (₹)</span>
                  <div className="d-flex align-items-center gap-2">
                    <label className="small text-muted fw-semibold mb-0">RTO Type:</label>
                    <select
                      className="form-select form-select-sm w-auto"
                      value={priceRtoType}
                      onChange={(e) => handlePriceRtoTypeChange(e.target.value)}
                    >
                      <option value="gujarat_rto">
                        Gujarat RTO{priceVariantRtoRates ? ` (₹${formatIndianCurrency(priceVariantRtoRates.gujarat_rto)})` : ""}
                      </option>
                      <option value="bh_rto">
                        BH RTO{priceVariantRtoRates ? ` (₹${formatIndianCurrency(priceVariantRtoRates.bh_rto)})` : ""}
                      </option>
                      <option value="crtm">
                        CRTM{priceVariantRtoRates ? ` (₹${formatIndianCurrency(priceVariantRtoRates.crtm)})` : ""}
                      </option>
                    </select>
                  </div>
                </div>

                <div className="row g-3">
                  {PRICE_BREAKDOWN_FIELDS.map(({ key, label }) => (
                    <div className="col-6 col-md-4" key={key}>
                      <label className="form-label text-dark fw-semibold small mb-1">{label}</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        className="form-control"
                        value={priceForm.price_breakdown?.[key] ?? 0}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setPriceForm((prev) => ({
                            ...prev,
                            price_breakdown: {
                              ...(prev.price_breakdown || EMPTY_PRICE_BREAKDOWN),
                              [key]: val,
                            },
                          }));
                        }}
                      />
                    </div>
                  ))}
                  <div className="col-12">
                    <label className="form-label text-dark fw-semibold small mb-1">
                      Reason for Price Change
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Insurance increased from ₹1,000 to ₹2,000 / RTO revised"
                      value={priceForm.price_revision_reason}
                      onChange={(e) => setPriceForm({ ...priceForm, price_revision_reason: e.target.value })}
                    />
                  </div>
                </div>

                <div className="alert alert-info border-0 small mt-3 mb-0">
                  <i className="bi bi-info-circle me-1"></i>
                  {isAdminUser
                    ? "Super Admin: Price changes apply immediately without approval."
                    : isManagerUser
                    ? "Sales Manager: Price change request will be sent to Super Admin for approval."
                    : "Sales Executive: Price change request will go to Sales Manager first, then Super Admin for final approval."}
                </div>
              </div>

              <div className="modal-footer-custom d-flex justify-content-end gap-2 pt-3">
                <button
                  type="button"
                  className="btn btn-outline-custom"
                  onClick={() => setShowPriceModal(false)}
                  disabled={isSubmittingPrice}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary d-inline-flex align-items-center gap-1"
                  disabled={isSubmittingPrice}
                >
                  {isSubmittingPrice ? <CustomLoader variant="inline" /> : <i className="bi bi-check-circle"></i>}
                  <span>{isSubmittingPrice ? "Saving..." : isAdminUser ? "Update Price" : "Send for Approval"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
            MODAL 3: DELETE CONFIRMATION
            =================================================================== */}
      {/* Move to Trash Modal */}
      {deleteTarget && (
        <div className="modal-backdrop-custom">
          <div className="modal-dialog-custom modal-sm ui-box-maxw-420" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-custom bg-danger text-white">
              <h5 className="modal-title-custom text-white mb-0 fs-6 fw-bold">
                <i className="bi bi-trash-fill me-2"></i> Move to Trash
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => !isDeleting && setDeleteTarget(null)}
                disabled={isDeleting}
              ></button>
            </div>
            <div className="modal-body-custom p-4 text-center">
              <p className="mb-2 text-dark">
                Move Deal <strong>{deleteTarget.deal_number}</strong> to trash?
              </p>
              <div className="text-secondary small">Customer: {deleteTarget.customer_name}</div>
              <div className="text-muted small mt-2">You can restore this deal anytime from the Trash tab.</div>
            </div>
            <div className="modal-footer-custom d-flex justify-content-between p-3">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger d-flex align-items-center gap-1"
                onClick={handleDeleteDeal}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <>
                    <CustomLoader variant="inline" />
                    <span>Moving...</span>
                  </>
                ) : (
                  <>
                    <i className="bi bi-trash"></i>
                    <span>Move to Trash</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Deal Modal */}
      {restoreTarget && (
        <div className="modal-backdrop-custom">
          <div className="modal-dialog-custom modal-sm ui-box-maxw-420" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-custom bg-success text-white">
              <h5 className="modal-title-custom text-white mb-0 fs-6 fw-bold">
                <i className="bi bi-arrow-counterclockwise me-2"></i> Restore Deal
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => !isRestoring && setRestoreTarget(null)}
                disabled={isRestoring}
              ></button>
            </div>
            <div className="modal-body-custom p-4 text-center">
              <p className="mb-2 text-dark">
                Restore Deal <strong>{restoreTarget.deal_number}</strong> back to active deals?
              </p>
              <div className="text-secondary small">Customer: {restoreTarget.customer_name}</div>
            </div>
            <div className="modal-footer-custom d-flex justify-content-between p-3">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setRestoreTarget(null)}
                disabled={isRestoring}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-success d-flex align-items-center gap-1"
                onClick={handleRestoreDeal}
                disabled={isRestoring}
              >
                {isRestoring ? (
                  <>
                    <CustomLoader variant="inline" />
                    <span>Restoring...</span>
                  </>
                ) : (
                  <>
                    <i className="bi bi-check-circle"></i>
                    <span>Yes, Restore Deal</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Force Delete Deal Modal */}
      {forceDeleteTarget && (
        <div className="modal-backdrop-custom">
          <div className="modal-dialog-custom modal-sm ui-box-maxw-420" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-custom bg-danger text-white">
              <h5 className="modal-title-custom text-white mb-0 fs-6 fw-bold">
                <i className="bi bi-exclamation-triangle-fill me-2"></i> Permanent Delete
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => !isForceDeleting && setForceDeleteTarget(null)}
                disabled={isForceDeleting}
              ></button>
            </div>
            <div className="modal-body-custom p-4 text-center">
              <p className="mb-2 text-dark">
                Are you sure you want to permanently delete deal <strong>{forceDeleteTarget.deal_number}</strong>?
              </p>
              <div className="text-secondary small">Customer: {forceDeleteTarget.customer_name}</div>
              <div className="text-danger small mt-2 fw-bold">
                ⚠️ This cannot be undone. All linked payment records will also be erased.
              </div>
            </div>
            <div className="modal-footer-custom d-flex justify-content-between p-3">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setForceDeleteTarget(null)}
                disabled={isForceDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger d-flex align-items-center gap-1"
                onClick={handleForceDeleteDeal}
                disabled={isForceDeleting}
              >
                {isForceDeleting ? (
                  <>
                    <CustomLoader variant="inline" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <i className="bi bi-trash3-fill"></i>
                    <span>Delete Forever</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
            MODAL 4: VIEW DEAL VOUCHER & PAYMENT HISTORY
            =================================================================== */}
      {viewDeal && (
        <div className="modal-backdrop-custom">
          <div
            className="modal-dialog-custom modal-lg"
            onClick={(e) => e.stopPropagation()}
            id="printable-deal-ledger"
          >
            <div className="modal-header-custom d-flex justify-content-between align-items-center">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-receipt text-info fs-5"></i>
                <h5 className="modal-title-custom text-white mb-0 fw-bold">
                  Deal Order Voucher & Ledger
                </h5>
              </div>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => setViewDeal(null)}
              ></button>
            </div>

            <div className="modal-body-custom py-3">
              {/* Official Dealership Header (Visible on Print) */}
              <div className="d-none print-only-block text-center border-bottom pb-3 mb-3">
                <div className="deals-box-4">
                  DEFENCE AUTOLINK
                </div>
                <div className="deals-box-5">
                  Head Office : D/601, 6th Floor, SG Business Hub, Nr. Gota Flyover, S. G. Highway, Gota, Ahmedabad-380060.<br />
                  Email: defenceautolink@gmail.com
                </div>
                <div className="deals-box-6">
                  OFFICIAL VEHICLE DEAL ORDER VOUCHER & PAYMENT RECEIPT
                </div>
                <div className="d-flex justify-content-between align-items-center mt-3 small text-muted px-2 ui-note-fs-12">
                  <span><strong>Deal Reference:</strong> <span className="font-monospace text-dark fw-bold">{viewDeal.deal_number}</span></span>
                  <span><strong>Booking Date:</strong> <span className="text-dark fw-semibold">{viewDeal.created_at ? viewDeal.created_at.split("T")[0] : new Date().toISOString().split("T")[0]}</span></span>
                  <span><strong>Status:</strong> <span className={viewDeal.deal_status === "cancelled" ? "text-danger fw-bold" : "text-success fw-bold"}>{viewDeal.deal_status === "cancelled" ? "Cancelled" : "Booking Confirmed"}</span></span>
                </div>
              </div>

              {/* Summary Banner */}
              <div className="p-3 mb-3 bg-light rounded border d-flex flex-wrap justify-content-between align-items-center gap-3">
                <div>
                  <span className="small text-muted text-uppercase fw-bold">Customer</span>
                  <h5 className="mb-0 text-dark fw-bold">{viewDeal.customer_name}</h5>
                  <div className="small text-muted">{viewDeal.customer_phone} • {viewDeal.customer_email || "N/A"}</div>
                </div>
                <div>
                  <span className="small text-muted text-uppercase fw-bold">Vehicle Specification</span>
                  <div className="fw-bold text-primary">{viewDeal.model_variant}</div>
                  <div className="small text-muted">
                    Color: {viewDeal.color || "Standard"} • VIN: {viewDeal.vin_chassis_number || "Pending"}
                  </div>
                  <div className="mt-1">
                    {viewDeal.has_insurance === "Yes" ? (
                      <span className="badge bg-success-subtle text-success border border-success-subtle ui-text-fs-11">
                        <i className="bi bi-shield-check me-1"></i>Insurance: Yes
                      </span>
                    ) : (
                      <span className="badge bg-secondary-subtle text-muted border ui-text-fs-11">
                        Insurance: No
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-end">
                  <span className="small text-muted text-uppercase fw-bold">Deal Value</span>
                  <h5 className="mb-0 text-dark fw-bold">₹{formatIndianCurrency(viewDeal.net_amount)}</h5>
                  <div className="small text-muted fst-italic ui-text-fs-11">
                    {numberToWords(viewDeal.net_amount)}
                  </div>
                </div>
              </div>

              {/* Financial Ledger Breakdown */}
              {(() => {
                const isCancelled = viewDeal.deal_status === "cancelled";
                const netVal = Number(viewDeal.net_amount || viewDeal.total_amount || 0);
                const paymentsList = Array.isArray(viewDeal.payments) ? viewDeal.payments : [];
                const recVal = Math.max(
                  Number(viewDeal.paid_amount || viewDeal.total_paid || 0),
                  paymentsList.filter((p) => p.status !== "rejected").reduce((s, p) => s + (Number(p.amount) || 0), 0)
                );
                const dueVal = isCancelled ? 0 : Math.max(0, netVal - recVal);

                return (
                  <div className="row g-2 mb-3 text-center">
                    <div className="col-4">
                      <div className="p-2 border rounded bg-white">
                        <span className="small text-muted">Total Net Amount</span>
                        <div className="fw-bold text-dark fs-6">
                          ₹{formatIndianCurrency(netVal)}
                        </div>
                      </div>
                    </div>
                    <div className="col-4">
                      <div className="p-2 border rounded bg-success-subtle">
                        <span className="small text-muted">Total Received</span>
                        <div className="fw-bold text-success fs-6">
                          ₹{formatIndianCurrency(recVal)}
                        </div>
                      </div>
                    </div>
                    <div className="col-4">
                      <div className="p-2 border rounded bg-danger-subtle">
                        <span className="small text-muted">Balance Due</span>
                        <div className="fw-bold text-danger fs-6">
                          ₹{formatIndianCurrency(dueVal)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Payment History Table */}
              <h6 className="fw-bold text-dark mb-2 d-flex align-items-center gap-1 border-bottom pb-1">
                <i className="bi bi-clock-history text-primary"></i> Payment Receipts Ledger
              </h6>

              {(!viewDeal.payments || viewDeal.payments.length === 0) ? (
                <p className="text-muted small py-2">No payment transactions recorded yet.</p>
              ) : (
                <div className="table-responsive ui-box">
                  <table className="table table-sm table-bordered align-middle mb-0">
                    <thead className="table-light small">
                      <tr>
                        <th>Date</th>
                        <th>Receipt #</th>
                        <th>Type</th>
                        <th>Mode</th>
                        <th>Reference / UTR</th>
                        <th>Bank</th>
                        <th>Received By</th>
                        <th className="text-end">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="small">
                      {viewDeal.payments.map((p, idx) => (
                        <tr key={p.id || idx}>
                          <td>{p.payment_date || new Date().toISOString().split("T")[0]}</td>
                          <td className="font-monospace text-primary fw-bold">
                            {p.receipt_number || `#REC-${p.id}`}
                          </td>
                          <td>
                            <span className="badge bg-light text-dark border">
                              {p.payment_type?.replace(/_/g, " ").toUpperCase()}
                            </span>
                          </td>
                          <td>
                            <span className="badge bg-info-subtle text-info">
                              {p.payment_mode?.toUpperCase()}
                            </span>
                          </td>
                          <td className="font-monospace">{p.transaction_reference || "-"}</td>
                          <td>{p.bank_name || "-"}</td>
                          <td className="fw-semibold text-dark">
                            {p.received_by || p.recorded_by_name || p.recorded_by?.name || "-"}
                          </td>
                          <td className="text-end fw-bold text-success">
                            ₹{formatIndianCurrency(p.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Official Terms & Seal (Visible on Print) */}
              <div className="d-none print-only-flex justify-content-between align-items-end mt-4 pt-3 border-top">
                <div className="deals-box-7">
                  <span className="small fw-bold text-dark d-block mb-1">Terms & Conditions:</span>
                  <ol className="small text-muted ps-3 mb-0 ui-list-fs-12">
                    <li>This is an official computer-generated voucher for your booking.</li>
                    <li>Token booking amounts are adjusted against final vehicle invoice upon delivery.</li>
                    <li>Vehicle allocation is subject to availability and CSD AFD portal approval.</li>
                  </ol>
                </div>
                <div className="text-center">
                  <div
                    className="mb-1 d-inline-block px-3 py-1 rounded ui-box-fs-12-fw-700-bordered"
                  >
                    DEFENCE AUTOLINK AUTHORIZED
                  </div>
                  <div className="small fw-semibold text-muted pt-2 border-top ui-box-fs-12">
                    This document does not require a physical signature.
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-footer-custom d-flex justify-content-between align-items-center pt-3">
              <button
                type="button"
                className="btn btn-outline-custom"
                onClick={() => setViewDeal(null)}
              >
                Close
              </button>
              <div className="d-flex gap-2">
                <button
                  type="button"
                  className="btn btn-primary d-inline-flex align-items-center gap-1"
                  onClick={() => printElement("printable-deal-ledger", "Deal Order Voucher & Ledger")}
                >
                  <i className="bi bi-printer"></i>
                  <span>Print Deal Receipt</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ===================================================================
            MODAL 5: VIEW & PRINT OFFICIAL DAL TAX INVOICE VOUCHER PREVIEW
            =================================================================== */}
      {selectedInvoiceForSingleView && (
        <div
          className="modal fade show d-block ui-box-bg-4"
          tabIndex="-1"
        >
          <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
            <div className="modal-content border-0 shadow-lg ui-box-4">
              {/* Modal Top Control Bar (Hidden on print) */}
              <div
                className="modal-header px-4 py-3 no-print ui-box-bg-color-3"
              >
                <div className="d-flex align-items-center gap-2">
                  <i className="bi bi-receipt fs-4 text-warning"></i>
                  <h5 className="modal-title fw-bold text-white mb-0">
                    Payment Receipt
                  </h5>
                  <span className="badge bg-light text-dark font-monospace ms-2">
                    {selectedInvoiceForSingleView.invoiceNo}
                  </span>
                </div>
                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-light d-flex align-items-center gap-1"
                    onClick={() => printElement("printable-single-invoice-voucher", "Tax Invoice Voucher")}
                  >
                    <i className="bi bi-printer-fill"></i>
                    <span>Print Voucher</span>
                  </button>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    onClick={() => setSelectedInvoiceForSingleView(null)}
                  ></button>
                </div>
              </div>

              {/* Printable Invoice Voucher Body */}
              <div className="modal-body p-4 bg-white" id="printable-single-invoice-voucher">
                {/* Voucher Header */}
                <div className="row pb-3 mb-3 border-bottom align-items-center">
                  <div className="col-7">
                    <div className="d-flex align-items-center gap-2">
                      <span
                        className="px-2.5 py-1 fw-bold text-white rounded font-monospace deals-text"
                      >
                        DAL
                      </span>
                      <div>
                        <h4 className="fw-bold mb-0 text-dark deals-title">
                          DEFENCE AUTOLINK
                        </h4>
                        <span className="small text-muted ui-text-fs-11">
                          Official Multi-Brand Automotive Showroom • CSD AFD Invoicing
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="col-5 text-end">
                    <div className="p-2 rounded bg-light border text-end d-inline-block">
                      <span className="badge bg-success-subtle text-success text-uppercase mb-1 d-block">
                        RECEIPT
                      </span>
                      <div className="small">
                        Receipt No:{" "}
                        <strong className="font-monospace text-dark">
                          {selectedInvoiceForSingleView.invoiceNo}
                        </strong>
                      </div>
                      <div className="small text-muted">
                        Date: <strong>{selectedInvoiceForSingleView.date}</strong>
                      </div>
                      <div className="small text-muted">
                        Deal Ref:{" "}
                        <strong className="font-monospace text-dark">
                          {selectedInvoiceForSingleView.dealNumber || "DEAL-CSD"}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Customer & Vehicle Grid */}
                <div className="row g-3 mb-4">
                  <div className="col-6">
                    <div className="border rounded p-3 h-100 bg-light">
                      <span className="small text-uppercase fw-bold text-muted d-block mb-1">
                        Billed To (Customer Particulars):
                      </span>
                      <div className="fw-bold text-dark fs-6 mb-1">
                        {selectedInvoiceForSingleView.customerName}
                      </div>
                      <div className="small text-muted">
                        Mobile: <strong>{selectedInvoiceForSingleView.mobile}</strong>
                      </div>
                      {selectedInvoiceForSingleView.email && (
                        <div className="small text-muted">
                          Email: {selectedInvoiceForSingleView.email}
                        </div>
                      )}
                      <div className="small text-muted">
                        City: {selectedInvoiceForSingleView.city || "Ahmedabad, Gujarat"}
                      </div>
                    </div>
                  </div>

                  <div className="col-6">
                    <div className="border rounded p-3 h-100 bg-light">
                      <span className="small text-uppercase fw-bold text-muted d-block mb-1">
                        Vehicle Booking Details:
                      </span>
                      <div className="fw-bold text-primary fs-6 mb-1">
                        {selectedInvoiceForSingleView.vehicle}
                      </div>
                      <div className="small text-muted">
                        Color: <strong>{selectedInvoiceForSingleView.color || "Standard"}</strong>
                      </div>
                      {selectedInvoiceForSingleView.vin && (
                        <div className="small text-muted font-monospace">
                          VIN / Chassis: {selectedInvoiceForSingleView.vin}
                        </div>
                      )}
                      <div className="small text-muted">
                        Payment Type: <strong>{selectedInvoiceForSingleView.installmentTitle}</strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="table-responsive mb-3">
                  <table className="table table-bordered align-middle mb-0">
                    <thead className="table-light small text-uppercase">
                      <tr>
                        <th className="text-center ui-head-cell-w-40">#</th>
                        <th>Item Description</th>
                        <th className="text-end ui-head-cell-w-160">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="ui-tbody-fs-14">
                      {(selectedInvoiceForSingleView.items || []).map((it, idx) => (
                        <tr key={idx}>
                          <td className="text-center text-muted">{idx + 1}</td>
                          <td className="fw-semibold text-dark">{it.desc}</td>
                          <td className="text-end fw-bold text-dark">₹{formatIndianCurrency(it.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan="2" className="text-end fw-bold text-dark pt-3">
                          Invoice Total:
                        </td>
                        <td className="text-end fw-bold fs-6 text-success pt-3">
                          ₹{formatIndianCurrency(selectedInvoiceForSingleView.amountPaid)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Payment Details */}
                <div className="row g-3 mb-4">
                  <div className="col-7">
                    <div className="border rounded p-3 bg-light">
                      <span className="small text-uppercase fw-bold text-muted d-block mb-1">
                        Payment Mode & Verification:
                      </span>
                      <div className="small">
                        <div>
                          Payment Method: <strong>{selectedInvoiceForSingleView.paymentMode}</strong>
                        </div>
                        {selectedInvoiceForSingleView.paymentMode?.toLowerCase() !== "cash" && (
                          <div>
                            UTR / Transaction Ref:{" "}
                            <strong className="font-monospace text-dark">
                              {selectedInvoiceForSingleView.transactionRef || "Verified"}
                            </strong>
                          </div>
                        )}
                        {selectedInvoiceForSingleView.receivedBy && (
                          <div>
                            Received By: <strong>{selectedInvoiceForSingleView.receivedBy}</strong>
                          </div>
                        )}
                        {selectedInvoiceForSingleView.remarks && (
                          <div className="mt-1 text-muted">
                            Remarks: {selectedInvoiceForSingleView.remarks}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="col-5">
                    <div className="border rounded p-3 bg-light text-end">
                      <div className="d-flex justify-content-between small text-muted mb-1">
                        <span>Total Agreed Deal Value:</span>
                        <strong className="text-dark">
                          ₹{formatIndianCurrency(selectedInvoiceForSingleView.totalDealAmount)}
                        </strong>
                      </div>
                      <div className="d-flex justify-content-between small text-muted mb-1">
                        <span>Paid in this Invoice:</span>
                        <strong className="text-success">
                          ₹{formatIndianCurrency(selectedInvoiceForSingleView.amountPaid)}
                        </strong>
                      </div>
                      <hr className="my-2" />
                      <div className="d-flex justify-content-between fw-bold">
                        <span>Invoice Status:</span>
                        <span className="text-success">RECEIVED / PAID</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Signatures & Terms */}
                <div className="row pt-4 mt-2 border-top align-items-end">
                  <div className="col-7">
                    <span className="small fw-bold text-dark d-block mb-1">
                      Terms & Conditions:
                    </span>
                    <ol className="small text-muted ps-3 mb-0 ui-list-fs-12">
                      <li>This is an official computer-generated receipt for your payment.</li>
                      <li>Token booking amounts are adjusted against final vehicle invoice upon delivery.</li>
                      <li>Vehicle allocation is subject to availability and CSD AFD portal approval.</li>
                    </ol>
                  </div>

                  <div className="col-5 text-center">
                    <div
                      className="mb-1 d-inline-block px-3 py-1 rounded ui-box-fs-12-fw-700-bordered"
                    >
                      DEFENCE AUTOLINK AUTHORIZED
                    </div>
                    <div
                      className="small fw-semibold text-muted pt-3 border-top mx-auto ui-box-maxw-280"
                    >
                      This document does not require a physical signature.
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer Controls */}
              <div className="modal-footer px-4 py-3 bg-light no-print d-flex justify-content-between">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setSelectedInvoiceForSingleView(null)}
                >
                  Close Preview
                </button>

                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-primary d-flex align-items-center gap-1 fw-bold ui-btn-bg-bordered"
                    onClick={() => printElement("printable-single-invoice-voucher", "Tax Invoice Voucher")}
                  >
                    <i className="bi bi-printer-fill me-1"></i>
                    <span>Print Invoice</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
            MODAL 6: MONEY RETURN & DEAL CANCELLATION (VOUCHER INPUT MODAL)
            ========================================================================= */}
      {showRefundModal && selectedDealForRefund && (
        <div
          className="modal fade show d-block ui-box-bg-5"
          tabIndex="-1"
          onClick={() => setShowRefundModal(false)}
        >
          <div
            className="modal-dialog modal-dialog-centered modal-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-content border-0 shadow-lg deals-box-8">
              {/* Header */}
              <div
                className="modal-header px-4 py-3 text-white d-flex align-items-center justify-content-between ui-box-bg-6"
              >
                <div className="d-flex align-items-center gap-3">
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center text-white deals-box-9"
                  >
                    <i className="bi bi-arrow-counterclockwise fs-5 text-warning"></i>
                  </div>
                  <div>
                    <h5 className="modal-title fw-bold text-white mb-0">
                      Money Return & Deal Cancellation
                    </h5>
                    <span className="small ui-text-color">
                      Deal #{selectedDealForRefund.deal_number} • Customer: {selectedDealForRefund.customer_name}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowRefundModal(false)}
                ></button>
              </div>

              {/* Form Body */}
              <form onSubmit={handleConfirmRefundCancel}>
                <div className="modal-body px-4 py-4">
                  {/* Deal & Financial Summary Banner */}
                  <div className="row g-3 mb-4">
                    <div className="col-12 col-md-4">
                      <div className="card bg-light border-0 p-3 rounded-3">
                        <span className="small text-muted text-uppercase fw-semibold">Net Deal Amount</span>
                        <h4 className="fw-bold text-dark my-1">
                          ₹{formatIndianCurrency(selectedDealForRefund.net_amount || selectedDealForRefund.total_amount)}
                        </h4>
                        <span className="small text-muted">{selectedDealForRefund.model_variant}</span>
                      </div>
                    </div>
                    <div className="col-12 col-md-4">
                      <div className="card bg-success-subtle border-0 p-3 rounded-3">
                        <span className="small text-success text-uppercase fw-semibold">Total Paid So Far</span>
                        <h4 className="fw-bold text-success my-1">
                          ₹{formatIndianCurrency(refundForm.total_received)}
                        </h4>
                        <span className="small text-success">Advance / Cleared Amount</span>
                      </div>
                    </div>
                    <div className="col-12 col-md-4">
                      <div className="card bg-danger-subtle border-0 p-3 rounded-3">
                        <span className="small text-danger text-uppercase fw-semibold">Delivery Stage</span>
                        <h4 className="fw-bold text-danger my-1">
                          Cancelling Deal
                        </h4>
                        <span className="small text-danger">Balance Due will be set to ₹0</span>
                      </div>
                    </div>
                  </div>

                  {/* Refund Inputs */}
                  <div className="border rounded-3 p-3 bg-white mb-3 shadow-xs">
                    <h6 className="fw-bold text-dark mb-3 d-flex align-items-center gap-2">
                      <i className="bi bi-cash-stack text-success"></i>
                      Refund Payment Details
                    </h6>

                    <div className="row g-3">
                      <div className="col-12 col-md-6">
                        <label className="form-label small fw-bold text-success">
                          Refund Amount to Return (₹) *
                        </label>
                        <div className="input-group">
                          <span className="input-group-text bg-success-subtle text-success fw-bold">₹</span>
                          <input
                            type="number"
                            min="0"
                            max={refundForm.total_received}
                            className="form-control fw-bold text-success fs-5"
                            value={refundForm.refund_amount}
                            onChange={(e) => handleRefundAmountChange(e.target.value)}
                            required
                          />
                        </div>
                        <span className="text-success small ui-text-fs-11">
                          Actual money returned to customer (Max: ₹{formatIndianCurrency(refundForm.total_received)}).
                        </span>
                      </div>

                      <div className="col-12 col-md-6">
                        <label className="form-label small fw-bold text-dark">
                          Refund Payment Mode *
                        </label>
                        <select
                          className="form-select"
                          value={refundForm.payment_mode}
                          onChange={(e) => setRefundForm({ ...refundForm, payment_mode: e.target.value })}
                          required
                        >
                          <option value="">Select Payment Mode</option>
                          <option value="CASH">Cash</option>
                          <option value="Bank Transfer (NEFT/RTGS)">Bank Transfer (NEFT/RTGS)</option>
                          <option value="UPI / GPay">UPI / Google Pay / PhonePe</option>
                          <option value="Cheque">Cheque</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>

                      {Boolean(refundForm.payment_mode) && !(refundForm.payment_mode === "CASH" || refundForm.payment_mode === "Cash") && (
                        <>
                          <div className="col-12 col-md-6">
                            <label className="form-label small fw-bold text-dark">
                              Transaction Ref / UTR / Cheque No
                            </label>
                            <input
                              type="text"
                              className="form-control font-monospace"
                              placeholder="e.g. UTR123456789 / CHQ-9901"
                              value={refundForm.transaction_reference}
                              onChange={(e) => setRefundForm({ ...refundForm, transaction_reference: e.target.value })}
                            />
                          </div>

                          <div className="col-12 col-md-6">
                            <label className="form-label small fw-bold text-dark">
                              Bank / Disbursed Account
                            </label>
                            <input
                              type="text"
                              className="form-control"
                              placeholder="e.g. HDFC Bank Dealership A/c"
                              value={refundForm.bank_name}
                              onChange={(e) => setRefundForm({ ...refundForm, bank_name: e.target.value })}
                            />
                          </div>
                        </>
                      )}

                      <div className="col-12 col-md-6">
                        <label className="form-label small fw-bold text-dark">
                          Cancellation Reason *
                        </label>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="Enter cancellation reason..."
                          value={refundForm.reason}
                          onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
                          required
                        />
                      </div>

                      <div className="col-12">
                        <label className="form-label small fw-bold text-dark">
                          Additional Notes / Remarks
                        </label>
                        <textarea
                          className="form-control"
                          rows="2"
                          placeholder="Optional cancellation notes or customer agreement reference..."
                          value={refundForm.notes}
                          onChange={(e) => setRefundForm({ ...refundForm, notes: e.target.value })}
                        ></textarea>
                      </div>
                    </div>
                  </div>

                  {/* Caution Alert */}
                  <div className="alert alert-warning d-flex align-items-center gap-2 py-2 px-3 small mb-0 rounded-3">
                    <i className="bi bi-exclamation-triangle-fill fs-5 text-warning"></i>
                    <div>
                      <strong>Notice:</strong> This action will mark this Deal as <strong>Cancelled</strong>, exclude it from <strong>Active Deals</strong> and <strong>Pipeline</strong>, set Pending Receivables to <strong>₹0</strong>, and generate a Credit Note / Refund Voucher.
                    </div>
                  </div>
                </div>

                {/* Footer */}
                <div className="modal-footer px-4 py-3 bg-light d-flex justify-content-between">
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setShowRefundModal(false)}
                    disabled={isSubmittingRefund}
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    className="btn btn-danger d-inline-flex align-items-center gap-2 fw-bold px-4"
                    disabled={isSubmittingRefund}
                  >
                    {isSubmittingRefund ? (
                      <>
                        <CustomLoader variant="inline" />
                        <span>Processing Refund...</span>
                      </>
                    ) : (
                      <>
                        <i className="bi bi-check-circle-fill"></i>
                        <span>Confirm Refund & Cancel Deal</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
            MODAL 7: OFFICIAL PRINTABLE REFUND VOUCHER & CANCELLATION RECEIPT
            ========================================================================= */}
      {refundSuccessVoucher && (
        <div
          className="modal fade show d-block deals-box-10"
          tabIndex="-1"
          onClick={() => setRefundSuccessVoucher(null)}
        >
          <div
            className="modal-dialog modal-dialog-centered modal-lg print-modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="modal-content border-0 shadow-lg print-card-content ui-box-bg-7"
            >
              {/* Header */}
              <div
                className="modal-header px-4 py-3 text-white d-flex align-items-center justify-content-between no-print ui-box-bg-6"
              >
                <div className="d-flex align-items-center gap-2">
                  <i className="bi bi-receipt-cutoff fs-5 text-warning"></i>
                  <div>
                    <h5 className="modal-title fw-bold text-white mb-0">
                      Refund Voucher & Cancellation Receipt
                    </h5>
                    <span className="small text-white-50">
                      Voucher No: {refundSuccessVoucher.voucher_number} • Deal #{refundSuccessVoucher.deal_number}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setRefundSuccessVoucher(null)}
                ></button>
              </div>

              {/* Printable Invoice Voucher Body */}
              <div className="modal-body px-4 py-4 printable-deal-sheet" id="printable-refund-voucher">
                {/* Top Branding */}
                <div className="d-flex justify-content-between align-items-start border-bottom pb-3 mb-3">
                  <div>
                    <h4 className="fw-bold mb-0 ui-title-color">
                      DEFENCE AUTOLINK
                    </h4>
                    <div className="small text-muted">
                      CSD Canteen Authorized Military Automobile Consultancy
                    </div>
                    <div className="small text-muted">
                      Reg. Address: CSD Depot Road, Ahmedabad, Gujarat, India
                    </div>
                    <div className="small text-muted">
                      GSTIN: 24AAACD1234F1Z5 | Support: +91 98765 43210
                    </div>
                  </div>
                  <div className="text-end">
                    <span className="badge bg-danger text-white fs-6 px-3 py-1 text-uppercase fw-bold">
                      Deal Cancelled • Refund Voucher
                    </span>
                    <div className="small text-muted mt-2">
                      Voucher No: <strong className="text-dark font-monospace">{refundSuccessVoucher.voucher_number}</strong>
                    </div>
                    <div className="small text-muted">
                      Receipt No: <strong className="text-dark font-monospace">{refundSuccessVoucher.receipt_number}</strong>
                    </div>
                    <div className="small text-muted">
                      Date: <strong>{refundSuccessVoucher.date}</strong>
                    </div>
                  </div>
                </div>

                {/* Customer & Vehicle Info */}
                <div className="row g-3 mb-3">
                  <div className="col-6">
                    <div className="border rounded p-3 h-100 bg-light">
                      <span className="small text-uppercase fw-bold text-muted d-block mb-1">
                        Customer Information:
                      </span>
                      <div className="fw-bold text-dark fs-6 mb-1">{refundSuccessVoucher.customer_name}</div>
                      <div className="small text-muted">
                        Phone: <strong>{refundSuccessVoucher.customer_phone || "—"}</strong>
                      </div>
                      <div className="small text-muted">
                        Deal Number: <strong className="font-monospace text-primary">{refundSuccessVoucher.deal_number}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="col-6">
                    <div className="border rounded p-3 h-100 bg-light">
                      <span className="small text-uppercase fw-bold text-muted d-block mb-1">
                        Booked Vehicle Particulars:
                      </span>
                      <div className="fw-bold text-primary fs-6 mb-1">{refundSuccessVoucher.vehicle}</div>
                      <div className="small text-muted">
                        Total Deal Value: <strong>₹{formatIndianCurrency(refundSuccessVoucher.total_deal_amount)}</strong>
                      </div>
                      <div className="small text-danger">
                        Status: <strong>Cancelled / Refunded</strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Refund Breakdown Table */}
                <div className="table-responsive mb-3">
                  <table className="table table-bordered align-middle mb-0">
                    <thead className="table-light small text-uppercase">
                      <tr>
                        <th>Particulars</th>
                        <th className="text-center ui-head-cell-w-160">Payment Mode</th>
                        <th className="text-center ui-head-cell-w-180">Reference / UTR</th>
                        <th className="text-end ui-head-cell-w-160">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="ui-tbody-fs-14-2">
                      <tr>
                        <td>
                          <strong>Advance / Payment Received for Booking</strong>
                          <div className="small text-muted">Original customer installment payment credited</div>
                        </td>
                        <td className="text-center">—</td>
                        <td className="text-center font-monospace small">Prior Credit</td>
                        <td className="text-end fw-bold text-dark">
                          ₹{formatIndianCurrency(refundSuccessVoucher.total_received)}
                        </td>
                      </tr>
                      <tr className="bg-success-subtle">
                        <td>
                          <strong className="text-success fs-6">
                            <i className="bi bi-check-circle-fill me-1"></i> Net Refund Amount Paid to Customer
                          </strong>
                          <div className="small text-muted">Disbursed back to customer's account</div>
                        </td>
                        <td className="text-center fw-semibold text-dark">
                          {refundSuccessVoucher.payment_mode}
                        </td>
                        <td className="text-center font-monospace small text-dark">
                          {refundSuccessVoucher.transaction_reference}
                        </td>
                        <td className="text-end fw-bold fs-5 text-success">
                          ₹{formatIndianCurrency(refundSuccessVoucher.refund_amount)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Reason & Balance Due Summary */}
                <div className="row g-3 mb-4">
                  <div className="col-7">
                    <div className="border rounded p-3 bg-light">
                      <span className="small text-uppercase fw-bold text-muted d-block mb-1">
                        Cancellation Reason & Remarks:
                      </span>
                      <div className="small text-dark fw-semibold mb-1">
                        {refundSuccessVoucher.reason}
                      </div>
                      <div className="small text-muted">
                        Customer and dealership mutually agree that booking #{refundSuccessVoucher.deal_number} stands cancelled with full settlement of dues.
                      </div>
                    </div>
                  </div>
                  <div className="col-5">
                    <div className="border rounded p-3 bg-light text-end">
                      <div className="d-flex justify-content-between small text-muted mb-1">
                        <span>Updated Deal Status:</span>
                        <span className="badge bg-danger">CANCELLED</span>
                      </div>
                      <div className="d-flex justify-content-between small text-muted mb-1">
                        <span>Pending Receivables:</span>
                        <strong className="text-success">₹0.00 (Nil)</strong>
                      </div>
                      <hr className="my-2" />
                      <div className="d-flex justify-content-between fw-bold">
                        <span>Settlement Status:</span>
                        <span className="text-success">REFUND COMPLETED</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Signatures */}
                <div className="row pt-4 mt-2">
                  <div className="col-6 text-center">
                    <div className="deals-box-11">
                      <span className="small text-muted fw-bold">Customer Signature</span>
                    </div>
                  </div>
                  <div className="col-6 text-center">
                    <div className="deals-box-11">
                      <span className="small text-muted fw-bold">Authorized Signatory / Seal</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer Controls */}
              <div className="modal-footer px-4 py-3 bg-light no-print d-flex justify-content-between">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setRefundSuccessVoucher(null)}
                >
                  Close Preview
                </button>

                <button
                  type="button"
                  className="btn btn-primary d-flex align-items-center gap-1 fw-bold ui-btn-bg-bordered"
                  onClick={() => printElement("printable-refund-voucher", "Refund Voucher & Cancellation Receipt")}
                >
                  <i className="bi bi-printer-fill me-1"></i>
                  <span>Print Refund Receipt</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
