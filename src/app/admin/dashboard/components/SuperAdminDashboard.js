"use client";

import React, { useState, useEffect } from "react";
import { getTodayIsoDate } from "@/utils/dateFormat";
import Link from "next/link";
import axios from "axios";
import { useToast } from "@/app/components/Toast";
import discountApprovalApi from "@/services/discountApprovalApi";
import dealApi from "@/services/dealApi";
import { hasAccessoriesValue, formatAccessoriesDisplay } from "@/utils/followUpOptions";
import BookingKpiCards from "./BookingKpiCards";
import CustomLoader from "@/components/common/CustomLoader";
import useAsyncAction from "@/utils/useAsyncAction";

export default function SuperAdminDashboard({ onAddLead }) {
  const { run, isPending } = useAsyncAction();
  const { showToast } = useToast();
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

  // Dashboard Live Stats State
  const [stats, setStats] = useState(null);
  const [isLoadingStats, setIsLoadingStats] = useState(true);

  // Approvals State (Discount, Update Price, Invoice Approvals)
  const [approvals, setApprovals] = useState([]);
  const [priceApprovals, setPriceApprovals] = useState([]);
  const [invoiceApprovals, setInvoiceApprovals] = useState([]);
  const [isLoadingApprovals, setIsLoadingApprovals] = useState(true);

  // Fetch Live Dashboard Statistics (KPIs, Pipeline, Deliveries, Activities)
  const fetchDashboardStats = async () => {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.get(`${API_URL}/dashboard/stats`, { headers });
      if (res.data?.status && res.data?.data) {
        setStats(res.data.data);
      }
    } catch (e) {
      console.error("Failed to fetch dashboard stats:", e);
    } finally {
      setIsLoadingStats(false);
    }
  };

  // Fetch Pending Approvals (Discount, Update Price, Invoice Approvals)
  const fetchApprovals = async () => {
    try {
      const [discountRes, priceRes, invoiceRes] = await Promise.allSettled([
        discountApprovalApi.getPendingApprovals(),
        dealApi.getDeals({ price_revision_status: "admin_pending", per_page: 200 }),
        dealApi.getPayments({ approval_stage: "admin_pending", per_page: 200 }),
      ]);

      const data = discountRes.status === "fulfilled" ? discountRes.value : [];
      const mapped = (data || []).map((item) => {
        const cashDisc = Number(item.cash_discount || 0);
        const accDiscRaw = item.accessories_discount ?? "0";
        const hasAcc = hasAccessoriesValue(accDiscRaw);
        const accDisplay = formatAccessoriesDisplay(accDiscRaw);
        const otherDisc = Number(item.other_discount || 0);
        const totalDisc = Number(item.discount_amount || 0);
        const breakdownStr =
          cashDisc > 0 || hasAcc || otherDisc > 0
            ? `Cash: ₹${cashDisc.toLocaleString("en-IN")} • Accessories: ${accDisplay} • Other: ₹${otherDisc.toLocaleString("en-IN")}`
            : "";

        return {
          id: item.id,
          deal_id: item.deal_id,
          deal_number: item.deal_number,
          name: item.customer_name || item.name || "Customer",
          badge: item.deal_number ? `DEAL ${item.deal_number}` : (item.badge || "DISCOUNT"),
          badgeBg: item.badge === "SOURCING" ? "#FEF3C7" : "#FEE2E2",
          badgeColor: item.badge === "SOURCING" ? "#D97706" : "#DC2626",
          borderAccent: item.badge === "SOURCING" ? "#F59E0B" : "#DC2626",
          vehicle: item.vehicle_name || item.vehicle || "Vehicle",
          cash_discount: cashDisc,
          accessories_discount: accDiscRaw,
          other_discount: otherDisc,
          discount_amount: totalDisc,
          proposed_price: item.proposed_price,
          total_amount: item.total_amount,
          approval_stage: item.approval_stage || "admin_pending",
          manager_action_by_name: item.manager_action_by_name || null,
          manager_action_at: item.manager_action_at || null,
          requested_by_name: item.requested_by_name || null,
          detail:
            item.detail ||
            `Total Discount: ₹${totalDisc.toLocaleString("en-IN")}${
              breakdownStr ? ` (${breakdownStr})` : ""
            }${
              item.proposed_price ? ` • Net Price: ₹${Number(item.proposed_price).toLocaleString("en-IN")}` : ""
            }${item.requested_by_name ? ` • By: ${item.requested_by_name}` : ""}`,
          status: item.status || "pending",
        };
      });
      setApprovals(mapped);

      const priceList =
        priceRes.status === "fulfilled" && priceRes.value?.status && Array.isArray(priceRes.value.data)
          ? priceRes.value.data
          : [];
      setPriceApprovals(priceList);

      const invoiceList =
        invoiceRes.status === "fulfilled" && Array.isArray(invoiceRes.value?.data)
          ? invoiceRes.value.data
          : [];
      setInvoiceApprovals(invoiceList);
    } catch (e) {
      console.error("Failed to fetch approvals:", e);
    } finally {
      setIsLoadingApprovals(false);
    }
  };

  useEffect(() => {
    fetchDashboardStats();
    fetchApprovals();

    const handleUpdate = () => {
      fetchDashboardStats();
      fetchApprovals();
    };

    window.addEventListener("csd_approvals_updated", handleUpdate);
    return () => window.removeEventListener("csd_approvals_updated", handleUpdate);
  }, []);

  // Handle Approve / Reject
  const handleApprovalAction = async (id, action) => {
    const item = approvals.find((a) => a.id === id);
    const actionLower = action.toLowerCase();
    const res = await discountApprovalApi.takeApprovalAction(id, actionLower);

    if (action === "Approve") {
      showToast(res?.message || `Approved discount for ${item ? item.name : "Customer"}! Deal marked Booking Done.`, "success");
    } else {
      showToast(res?.message || `Rejected discount request for ${item ? item.name : "Customer"}.`, "warning");
    }

    setApprovals((prev) => prev.filter((a) => a.id !== id));
    fetchDashboardStats();
  };

  // Handle Price Revision Approve / Reject from Dashboard
  const handlePriceApprovalAction = async (deal, action) => {
    try {
      if (action === "Approve") {
        const res = await dealApi.approvePriceRevision(deal.id);
        showToast(res?.message || "Price change approved!", "success");
      } else {
        const res = await dealApi.rejectPriceRevision(deal.id, "Price change rejected");
        showToast(res?.message || "Price change rejected.", "warning");
      }
      setPriceApprovals((prev) => prev.filter((item) => item.id !== deal.id));
      fetchDashboardStats();
    } catch (err) {
      showToast(err?.response?.data?.message || `Failed to ${action.toLowerCase()} price change.`, "error");
    }
  };

  // Handle Invoice Approve / Reject from Dashboard
  const handleInvoiceApprovalAction = async (payment, action) => {
    try {
      if (action === "Approve") {
        const res = await dealApi.approveInvoicePayment(payment.id);
        showToast(res?.message || "Invoice approved!", "success");
      } else {
        const res = await dealApi.rejectInvoicePayment(payment.id, "Invoice rejected");
        showToast(res?.message || "Invoice rejected.", "warning");
      }
      setInvoiceApprovals((prev) => prev.filter((p) => p.id !== payment.id));
      fetchDashboardStats();
    } catch (err) {
      showToast(err?.response?.data?.message || `Failed to ${action.toLowerCase()} invoice.`, "error");
    }
  };

  const totalPendingApprovalsCount = approvals.length + priceApprovals.length + invoiceApprovals.length;

  const currentDateDisplay = stats?.date_display || new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const kpis = stats?.kpis || {};
  const pipeline = stats?.pipeline || {};
  const upcomingDeliveries = stats?.upcoming_deliveries || [];
  const recentActivities = stats?.recent_activities || [];

  return (
    <div className="container-fluid px-0 pb-5">
      {/* ----------------------------------------------------
          1. HEADER SECTION: Business Overview & Date Pill
          ---------------------------------------------------- */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h1
            className="fw-bolder mb-1 text-dark ui-title-fs-30-spaced"
          >
            Business Overview
          </h1>
          <p className="text-secondary small mb-0">Here&apos;s your live business overview for today</p>
        </div>

        {/* Dynamic Date Pill */}
        <div>
          <span
            className="badge fw-semibold px-3 py-2 border text-dark ui-text-fs-13-bg-bordered"
          >
            {currentDateDisplay}
          </span>
        </div>
      </div>

      {/* ----------------------------------------------------
          2. QUICK ACTION BUTTONS ROW (Direct Page Navigation)
          ---------------------------------------------------- */}
      <div className="d-flex align-items-center gap-2 overflow-auto pb-2 mb-4 ui-cell-nowrap">
        {/* Lead (Solid Navy Button) - Redirects to Leads Page */}
        <Link
          href="/admin/leads"
          className="btn text-white d-inline-flex align-items-center justify-content-center gap-2 px-3 py-2 fw-semibold shadow-sm text-decoration-none super-admin-dashboard-link"
        >
          <i className="bi bi-funnel fs-6"></i>
          <span>Inquiry</span>
        </Link>

        {/* Quote - Redirects to Quotation Page */}
        <Link
          href="/admin/quotation"
          className="btn bg-white border d-inline-flex align-items-center justify-content-center gap-2 px-3 py-2 fw-semibold text-dark shadow-sm text-decoration-none super-admin-dashboard-link-2"
        >
          <i className="bi bi-file-earmark-text text-secondary fs-6"></i>
          <span>Quote</span>
        </Link>

        {/* Follow-Ups Hub - Redirects to Follow-Up Page */}
        <Link
          href="/admin/follow-up"
          className="btn bg-white border d-inline-flex align-items-center justify-content-center gap-2 px-3 py-2 fw-semibold text-dark shadow-sm text-decoration-none super-admin-dashboard-link-3"
        >
          <i className="bi bi-telephone-outbound text-secondary fs-6"></i>
          <span>Follow-Ups</span>
        </Link>

        {/* Booking & Deals - Redirects to Booking & Deals Page */}
        <Link
          href="/admin/deals"
          className="btn bg-white border d-inline-flex align-items-center justify-content-center gap-2 px-3 py-2 fw-semibold text-dark shadow-sm text-decoration-none super-admin-dashboard-link-4"
        >
          <i className="bi bi-car-front text-secondary fs-6"></i>
          <span>Bookings</span>
        </Link>
      </div>

      {/* ----------------------------------------------------
          3. CORE KPI STAT CARDS (Filtered Navigation on Click)
          ---------------------------------------------------- */}
      <div className="row g-3 mb-4 row-cols-2 row-cols-sm-3 row-cols-md-4 row-cols-xl">
        {/* Card 1: TOTAL INQUIRIES */}
        <div className="col">
          <Link
            href="/admin/leads?status=all"
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view all inquiries"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                TOTAL INQUIRIES
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg"
              >
                {kpis.lead_growth || "↑ 0%"}
              </span>
            </div>
            <div className="fw-bolder text-dark ui-box-fs-30">
              {isLoadingStats ? "..." : (kpis.total_leads ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-funnel text-primary"></i> All Inquiries
            </div>
          </Link>
        </div>

        {/* Card: OPEN INQUIRY */}
        <div className="col">
          <div className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-dark">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced">
                OPEN INQUIRY
              </span>
              <span className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg-2">
                Active
              </span>
            </div>
            <div className="fw-bolder text-dark ui-box-fs-30">
              {isLoadingStats ? "..." : (kpis.working_leads ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-layers text-primary"></i> New, Follow-Up &amp; Quoted
            </div>
          </div>
        </div>

        {/* Card: TODAY INQUIRY */}
        <div className="col">
          <Link
            href={`/admin/leads?status=New&start_date=${getTodayIsoDate()}&end_date=${getTodayIsoDate()}`}
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view today's new inquiries"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                TODAY INQUIRY
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg-2"
              >
                Today
              </span>
            </div>
            <div className="fw-bolder ui-box-fs-30-color">
              {isLoadingStats ? "..." : (kpis.today_new_leads ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-person-plus text-primary"></i> Fresh Inquiries Today
            </div>
          </Link>
        </div>

        {/* Card: TODAY FOLLOW-UP */}
        <div className="col">
          <Link
            href={`/admin/follow-up?start_date=${getTodayIsoDate()}&end_date=${getTodayIsoDate()}`}
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view today's follow-ups"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                TODAY FOLLOW-UP
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg-3"
              >
                Today
              </span>
            </div>
            <div className="fw-bolder text-dark ui-box-fs-30">
              {isLoadingStats ? "..." : (kpis.today_follow_up ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-telephone text-warning"></i> Today&apos;s Calls
            </div>
          </Link>
        </div>

        {/* Card: DROP & LOST */}
        <div className="col">
          <Link
            href="/admin/leads?status=Drop,Lost"
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view dropped & lost inquiries"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                DROP &amp; LOST
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg-5"
              >
                Closed
              </span>
            </div>
            <div className="fw-bolder ui-box-fs-30-color-4">
              {isLoadingStats ? "..." : (kpis.total_drop_lost ?? ((kpis.total_drop ?? 0) + (kpis.total_lost ?? 0)))}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-x-circle text-danger"></i> Dropped &amp; Lost
            </div>
          </Link>
        </div>

        {/* Cards: TODAY'S BOOKINGS & THIS MONTH BOOKINGS */}
        <BookingKpiCards dealsPath="/admin/deals" kpis={kpis} isLoadingStats={isLoadingStats} />
      </div>

        

      {/* ----------------------------------------------------
          4. MAIN SECTION: 2 COLUMNS
          ---------------------------------------------------- */}
      <div className="row g-4">
        {/* Left Column (Desktop: col-lg-7, col-xl-8) */}
        <div className="col-12 col-lg-7 col-xl-8">
          {/* SECTION: FOLLOW-UP PIPELINE / OUTCOMES (Screenshot 3 Statuses) */}
          <div className="card border rounded-4 p-4 bg-white shadow-sm mb-4">
            <div className="d-flex align-items-center justify-content-between mb-4">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-graph-up-arrow text-dark fs-5"></i>
                <h5 className="fw-bold text-dark mb-0 fs-6">Follow-Up Pipeline</h5>
              </div>
              <Link href="/admin/follow-up" className="btn btn-sm btn-link text-decoration-none p-0 text-muted small">
                View All <i className="bi bi-arrow-right"></i>
              </Link>
            </div>

            {/* Pipeline Stage Pills (6 Follow-Up Outcome Statuses from Screenshot 3 with Short Names) */}
            <div className="row g-2 text-center">
              {/* 1: Interested / Call Back -> Interested */}
              <div className="col-4 col-sm-4 col-md-2">
                <Link href="/admin/follow-up?outcome=Interested%20%2F%20Call%20Back" className="text-decoration-none text-dark d-block">
                  <div
                    className="d-flex align-items-center justify-content-center mx-auto mb-2 text-white fw-bold shadow-sm super-admin-dashboard-box"
                  >
                    {isLoadingStats ? "..." : (pipeline.interested ?? 0)}
                  </div>
                  <span className="fw-bold small text-dark d-block text-truncate ui-text-fs-13" title="Interested / Call Back">
                    Interested
                  </span>
                </Link>
              </div>

              {/* 2: Delivered */}
              <div className="col-4 col-sm-4 col-md-2">
                <Link href="/admin/follow-up?outcome=Delivered" className="text-decoration-none text-dark d-block">
                  <div
                    className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm ui-box-size-54-fs-18-bg"
                  >
                    {isLoadingStats ? "..." : (pipeline.delivered ?? 0)}
                  </div>
                  <span className="fw-bold small text-secondary d-block text-truncate ui-text-fs-13" title="Delivered">
                    Delivered
                  </span>
                </Link>
              </div>

              {/* 3: Negotiation / Price Discussion -> Negotiation */}
              <div className="col-4 col-sm-4 col-md-2">
                <Link href="/admin/follow-up?outcome=Negotiation%20%2F%20Price%20Discussion" className="text-decoration-none text-dark d-block">
                  <div
                    className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm ui-box-size-54-fs-18-bg"
                  >
                    {isLoadingStats ? "..." : (pipeline.negotiation ?? 0)}
                  </div>
                  <span className="fw-bold small text-secondary d-block text-truncate ui-text-fs-13" title="Negotiation / Price Discussion">
                    Negotiation
                  </span>
                </Link>
              </div>

              {/* 4: Not Reachable / Busy -> Not Reachable */}
              <div className="col-4 col-sm-4 col-md-2">
                <Link href="/admin/follow-up?outcome=Not%20Reachable%20%2F%20Busy" className="text-decoration-none text-dark d-block">
                  <div
                    className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm ui-box-size-54-fs-18-bg-2"
                  >
                    {isLoadingStats ? "..." : (pipeline.not_reachable ?? 0)}
                  </div>
                  <span className="fw-bold small text-secondary d-block text-truncate ui-text-fs-13" title="Not Reachable / Busy">
                    Not Reachable
                  </span>
                </Link>
              </div>

              {/* 5: Lost to Competitor / Lost of Lead -> Lost Lead */}
              <div className="col-4 col-sm-4 col-md-2">
                <Link href="/admin/follow-up?outcome=Lost%20to%20Competitor%20%2F%20Lost%20of%20Lead" className="text-decoration-none text-dark d-block">
                  <div
                    className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm ui-box-size-54-fs-18-bg-3"
                  >
                    {isLoadingStats ? "..." : (pipeline.lost ?? 0)}
                  </div>
                  <span className="fw-bold small text-danger d-block text-truncate ui-text-fs-13" title="Lost to Competitor / Lost of Lead">
                    Lost Inquiry
                  </span>
                </Link>
              </div>

              {/* 6: Booking Done */}
              <div className="col-4 col-sm-4 col-md-2">
                <Link href="/admin/follow-up?outcome=Booking%20Done" className="text-decoration-none text-dark d-block">
                  <div
                    className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm ui-box-size-54-fs-18-bg-4"
                  >
                    {isLoadingStats ? "..." : (pipeline.deal_won ?? 0)}
                  </div>
                  <span className="fw-bold small d-block text-truncate ui-text-fs-13-color" title="Booking Done">
                    Booking Done
                  </span>
                </Link>
              </div>
            </div>
          </div>

          {/* SECTION: PENDING APPROVALS */}
          <div className="mb-4">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-shield-exclamation text-danger fs-5"></i>
                <h5 className="fw-bold text-dark mb-0 fs-6">Pending Approvals</h5>
              </div>
              {totalPendingApprovalsCount > 0 && (
                <span className="badge fw-bold px-2 py-1 rounded-2 ui-text-fs-12-bg">
                  {totalPendingApprovalsCount} Action Req
                </span>
              )}
            </div>

            {isLoadingApprovals ? (
              <div className="card border rounded-4 p-4 text-center text-muted bg-white">
                <CustomLoader variant="inline" className="text-primary me-2" />
                <span>Loading pending approval requests...</span>
              </div>
            ) : (
              <div className="d-flex flex-column gap-4">
                {/* 1. Discount Approvals (Latest 3) */}
                <div className="card border rounded-4 p-3 bg-white shadow-sm">
                  <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
                    <div className="d-flex align-items-center gap-2">
                      <span className="fw-bold text-dark small">Discount Approvals</span>
                      <span className="badge bg-danger-subtle text-danger rounded-pill fw-bold">
                        {approvals.length}
                      </span>
                    </div>
                    <Link href="/admin/discount-approvals" className="btn btn-sm btn-outline-primary py-1 px-2">
                      View All
                    </Link>
                  </div>
                  {approvals.length === 0 ? (
                    <div className="text-muted small py-2 text-center">No pending discount approvals.</div>
                  ) : (
                    <div className="d-flex flex-column gap-3">
                      {approvals.slice(0, 3).map((app) => (
                        <div
                          key={app.id}
                          className="card border rounded-4 p-3 bg-white shadow-xs position-relative overflow-hidden"
                          style={{ borderLeft: `5px solid ${app.borderAccent}` }}
                        >
                          <div className="d-flex align-items-start justify-content-between mb-1">
                            <div>
                              <h6 className="fw-bold text-dark mb-0 fs-6">{app.name}</h6>
                              <div className="text-secondary small mt-1">{app.vehicle}</div>
                              {app.manager_action_by_name && (
                                <div className="mt-1">
                                  <span className="badge fw-semibold px-2 py-1 rounded-pill super-admin-dashboard-text">
                                    <i className="bi bi-check2-all me-1"></i>
                                    Manager Approved: {app.manager_action_by_name}
                                  </span>
                                </div>
                              )}
                              {app.requested_by_name && (
                                <div className="mt-1">
                                  <span className="badge bg-light text-dark border fw-semibold px-2 py-1 rounded-pill">
                                    <i className="bi bi-person-fill text-primary me-1"></i>
                                    Requested By: {app.requested_by_name}
                                  </span>
                                </div>
                              )}
                            </div>
                            <span
                              className="badge fw-bold px-2 py-1 rounded-1 ui-text-fs-12-spaced"
                              style={{ backgroundColor: app.badgeBg, color: app.badgeColor }}
                            >
                              {app.badge}
                            </span>
                          </div>

                          <div className="text-secondary small mb-3 ui-box-fs-13-2">
                            {(app.cash_discount > 0 || hasAccessoriesValue(app.accessories_discount) || app.other_discount > 0) ? (
                              <div className="rounded-3 p-2 mt-1 ui-box-bg-bordered-3">
                                <div className="row g-2 text-center mb-1">
                                  <div className="col-4">
                                    <span className="text-muted d-block ui-text-fs-11-2">Cash Disc.</span>
                                    <span className="fw-bold text-dark">₹{Number(app.cash_discount || 0).toLocaleString("en-IN")}</span>
                                  </div>
                                  <div className="col-4 border-start border-end">
                                    <span className="text-muted d-block ui-text-fs-11-2">Accessories Disc.</span>
                                    <span className="fw-bold text-dark">{formatAccessoriesDisplay(app.accessories_discount)}</span>
                                  </div>
                                  <div className="col-4">
                                    <span className="text-muted d-block ui-text-fs-11-2">Other Disc.</span>
                                    <span className="fw-bold text-dark">₹{Number(app.other_discount || 0).toLocaleString("en-IN")}</span>
                                  </div>
                                </div>
                                <div className="d-flex justify-content-between align-items-center pt-1 mt-1 border-top">
                                  <span>Total Disc: <strong className="text-danger">₹{Number(app.discount_amount || 0).toLocaleString("en-IN")}</strong></span>
                                  {app.proposed_price !== null && app.proposed_price !== undefined && (
                                    <span>Net Deal: <strong className="text-success">₹{Number(app.proposed_price).toLocaleString("en-IN")}</strong></span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              app.detail
                            )}
                          </div>

                          <div className="d-flex gap-2">
                            <button
                              disabled={isPending(`approve-${app.id}`) || isPending(`reject-${app.id}`)}
                              type="button"
                              className="btn flex-fill text-white py-2 fw-semibold shadow-sm super-admin-dashboard-btn"
                              onClick={() => run(`approve-${app.id}`, () => handleApprovalAction(app.id, "Approve"))}
                            >
                              {isPending(`approve-${app.id}`) && <CustomLoader variant="inline" className="me-1" />}
                              Approve
                            </button>
                            <button
                              disabled={isPending(`reject-${app.id}`) || isPending(`approve-${app.id}`)}
                              type="button"
                              className="btn flex-fill bg-white border py-2 fw-semibold shadow-sm super-admin-dashboard-btn-2"
                              onClick={() => run(`reject-${app.id}`, () => handleApprovalAction(app.id, "Reject"))}
                            >
                              {isPending(`reject-${app.id}`) && <CustomLoader variant="inline" className="me-1" />}
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Update Price Approvals (Latest 3) */}
                <div className="card border rounded-4 p-3 bg-white shadow-sm">
                  <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
                    <div className="d-flex align-items-center gap-2">
                      <span className="fw-bold text-dark small">Update Price Approvals</span>
                      <span className="badge bg-warning-subtle text-warning-emphasis rounded-pill fw-bold">
                        {priceApprovals.length}
                      </span>
                    </div>
                    <Link href="/admin/price-approvals" className="btn btn-sm btn-outline-primary py-1 px-2">
                      View All
                    </Link>
                  </div>
                  {priceApprovals.length === 0 ? (
                    <div className="text-muted small py-2 text-center">No pending price edit approvals.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {priceApprovals.slice(0, 3).map((deal) => {
                        const currTotal = Number(deal.total_amount || 0);
                        const nextTotal = Number(deal.pending_price_breakdown?.total_amount || currTotal);
                        return (
                          <div
                            key={deal.id}
                            className="border rounded-3 p-3 bg-light-subtle"
                          >
                            <div className="min-w-0 mb-2">
                              <div className="fw-bold text-dark small text-truncate">
                                {deal.lead?.name || deal.customer_name || "Customer"}
                              </div>
                              <div className="text-muted" style={{ fontSize: "12px" }}>
                                {deal.deal_number} • {deal.vehicle_name || deal.lead?.model_variant || "Vehicle"}
                              </div>
                              <div className="text-muted mt-1" style={{ fontSize: "12px" }}>
                                ₹{currTotal.toLocaleString("en-IN")} → <strong className="text-primary">₹{nextTotal.toLocaleString("en-IN")}</strong>
                              </div>
                            </div>
                            <div className="d-flex gap-2">
                              <button
                                type="button"
                                disabled={isPending(`price-approve-${deal.id}`) || isPending(`price-reject-${deal.id}`)}
                                className="btn flex-fill text-white py-2 fw-semibold shadow-sm super-admin-dashboard-btn"
                                onClick={() => run(`price-approve-${deal.id}`, () => handlePriceApprovalAction(deal, "Approve"))}
                              >
                                {isPending(`price-approve-${deal.id}`) && <CustomLoader variant="inline" className="me-1" />}
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={isPending(`price-approve-${deal.id}`) || isPending(`price-reject-${deal.id}`)}
                                className="btn flex-fill bg-white border py-2 fw-semibold shadow-sm super-admin-dashboard-btn-2"
                                onClick={() => run(`price-reject-${deal.id}`, () => handlePriceApprovalAction(deal, "Reject"))}
                              >
                                {isPending(`price-reject-${deal.id}`) && <CustomLoader variant="inline" className="me-1" />}
                                Reject
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 3. Generate Invoice Approvals (Latest 3) */}
                <div className="card border rounded-4 p-3 bg-white shadow-sm">
                  <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
                    <div className="d-flex align-items-center gap-2">
                      <span className="fw-bold text-dark small">Generate Invoice Approvals</span>
                      <span className="badge bg-info-subtle text-info-emphasis rounded-pill fw-bold">
                        {invoiceApprovals.length}
                      </span>
                    </div>
                    <Link href="/admin/invoice-approvals" className="btn btn-sm btn-outline-primary py-1 px-2">
                      View All
                    </Link>
                  </div>
                  {invoiceApprovals.length === 0 ? (
                    <div className="text-muted small py-2 text-center">No pending invoice approvals.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {invoiceApprovals.slice(0, 3).map((pay) => (
                        <div
                          key={pay.id}
                          className="border rounded-3 p-3 bg-light-subtle"
                        >
                          <div className="min-w-0 mb-2">
                            <div className="fw-bold text-dark small text-truncate">
                              {pay.deal?.lead?.name || pay.customer_name || "Customer"}
                            </div>
                            <div className="text-muted" style={{ fontSize: "12px" }}>
                              {pay.invoice_no || pay.receipt_number || `INV #${pay.id}`} • ₹{Number(pay.amount || 0).toLocaleString("en-IN")}
                            </div>
                          </div>
                          <div className="d-flex gap-2">
                            <button
                              type="button"
                              disabled={isPending(`inv-approve-${pay.id}`) || isPending(`inv-reject-${pay.id}`)}
                              className="btn flex-fill text-white py-2 fw-semibold shadow-sm super-admin-dashboard-btn"
                              onClick={() => run(`inv-approve-${pay.id}`, () => handleInvoiceApprovalAction(pay, "Approve"))}
                            >
                              {isPending(`inv-approve-${pay.id}`) && <CustomLoader variant="inline" className="me-1" />}
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={isPending(`inv-approve-${pay.id}`) || isPending(`inv-reject-${pay.id}`)}
                              className="btn flex-fill bg-white border py-2 fw-semibold shadow-sm super-admin-dashboard-btn-2"
                              onClick={() => run(`inv-reject-${pay.id}`, () => handleInvoiceApprovalAction(pay, "Reject"))}
                            >
                              {isPending(`inv-reject-${pay.id}`) && <CustomLoader variant="inline" className="me-1" />}
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column (Desktop: col-lg-5, col-xl-4) */}
        <div className="col-12 col-lg-5 col-xl-4">
          {/* SECTION: UPCOMING DELIVERIES (Dynamic from Deals) */}
          <div className="card border rounded-4 p-3 bg-white shadow-sm mb-4">
            <div className="d-flex align-items-center gap-2 mb-3">
              <i className="bi bi-truck text-dark fs-5"></i>
              <h5 className="fw-bold text-dark mb-0 fs-6">Upcoming Deliveries</h5>
            </div>

            <div className="d-flex flex-column">
              {isLoadingStats ? (
                <div className="text-center py-3 text-muted small">
                  <CustomLoader variant="inline" className="text-primary me-2" />
                  Loading deliveries...
                </div>
              ) : upcomingDeliveries.length === 0 ? (
                <div className="text-center py-3 text-muted small">
                  No upcoming deliveries scheduled.
                </div>
              ) : (
                upcomingDeliveries.map((item, idx) => (
                  <React.Fragment key={item.id || idx}>
                    <div className="py-2 d-flex align-items-center justify-content-between">
                      <div>
                        <h6 className="fw-bold text-dark mb-0 small">{item.customer_name}</h6>
                        <span className="text-secondary small ui-box-fs-12-2">
                          {item.detail} {item.vehicle ? `• ${item.vehicle}` : ""}
                        </span>
                      </div>
                      <span
                        className="badge fw-bold px-2 py-1 rounded-2 ui-text-fs-12"
                        style={{ backgroundColor: item.badge_bg || "#DCFCE7", color: item.badge_color || "#16A34A" }}
                      >
                        {item.status_label || "Scheduled"}
                      </span>
                    </div>
                    {idx < upcomingDeliveries.length - 1 && (
                      <hr className="my-2 ui-divider-bordered" />
                    )}
                  </React.Fragment>
                ))
              )}
            </div>
          </div>

          {/* SECTION: RECENT ACTIVITY (Dynamic from Activity Logs) */}
          <div className="card border rounded-4 p-3 bg-white shadow-sm mb-4">
            <div className="d-flex align-items-center gap-2 mb-3">
              <i className="bi bi-clock-history text-dark fs-5"></i>
              <h5 className="fw-bold text-dark mb-0 fs-6">Recent Activity</h5>
            </div>

            {/* Vertical Activity Timeline */}
            <div className="position-relative ps-3">
              {isLoadingStats ? (
                <div className="text-muted small py-2">
                  <CustomLoader variant="inline" className="text-primary me-2" />
                  Loading activity...
                </div>
              ) : recentActivities.length === 0 ? (
                <div className="text-muted small py-2">No recent activities recorded.</div>
              ) : (
                recentActivities.map((act, idx) => (
                  <div key={act.id || idx} className={`position-relative ${idx < recentActivities.length - 1 ? "mb-4" : ""}`}>
                    {/* Circle Bullet */}
                    <span
                      className="position-absolute rounded-circle super-admin-dashboard-text-2"
                      style={{ backgroundColor: act.dot_color || "#2563EB" }}
                    ></span>

                    {/* Connecting Line */}
                    {idx < recentActivities.length - 1 && (
                      <div
                        className="position-absolute super-admin-dashboard-box-2"
                      ></div>
                    )}

                    <div className="fw-semibold text-dark small">{act.text}</div>
                    <span className="text-muted ui-text-fs-12-2">
                      {act.time_ago}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
