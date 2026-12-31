"use client";

import React, { useState, useEffect } from "react";
import { getTodayIsoDate } from "@/utils/dateFormat";
import Link from "next/link";
import { usePathname } from "next/navigation";
import axios from "axios";
import { useToast } from "@/app/components/Toast";
import discountApprovalApi from "@/services/discountApprovalApi";
import dealApi from "@/services/dealApi";
import { formatAccessoriesDisplay } from "@/utils/followUpOptions";
import BookingKpiCards from "./BookingKpiCards";
import CustomLoader from "@/components/common/CustomLoader";
import { formatDateDDMMYYYY } from "@/utils/dateFormat";

export default function SalesManagerDashboard() {
  const { showToast } = useToast();
  const pathname = usePathname();
  const basePath = pathname?.startsWith("/sales-manager") ? "/sales-manager" : "/admin";
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

  // Live Dashboard Statistics (KPIs, Pipeline, Deliveries)
  const [stats, setStats] = useState(null);
  const [isLoadingStats, setIsLoadingStats] = useState(true);

  // Action Required State - Discount Approvals & Update Price Approvals
  const [pendingApprovals, setPendingApprovals] = useState([]);
  const [priceApprovals, setPriceApprovals] = useState([]);
  const [isLoadingApprovals, setIsLoadingApprovals] = useState(true);

  // Active Requirements (Latest 4 Leads)
  const [recentLeads, setRecentLeads] = useState([]);
  const [isLoadingLeads, setIsLoadingLeads] = useState(true);

  // Fetch Dashboard Stats (Same as Admin)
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

  // Fetch Pending Approvals (Discount + Update Price)
  const fetchPending = async () => {
    try {
      const [discountRes, priceRes] = await Promise.allSettled([
        discountApprovalApi.getPendingApprovals(),
        dealApi.getDeals({ price_revision_status: "manager_pending", per_page: 200 }),
      ]);
      setPendingApprovals(discountRes.status === "fulfilled" ? (discountRes.value || []) : []);
      const priceList =
        priceRes.status === "fulfilled" && priceRes.value?.status && Array.isArray(priceRes.value.data)
          ? priceRes.value.data
          : [];
      setPriceApprovals(priceList);
    } catch (e) {
      console.error("Failed to load approvals:", e);
    } finally {
      setIsLoadingApprovals(false);
    }
  };

  // Fetch Recent 4 Leads
  const fetchRecentLeads = async () => {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.get(`${API_URL}/leads`, { headers, params: { per_page: 4 } });
      const list = res.data?.data && Array.isArray(res.data.data) ? res.data.data : (Array.isArray(res.data) ? res.data : []);
      setRecentLeads(list.slice(0, 4));
    } catch (e) {
      console.error("Failed to fetch leads for dashboard:", e);
    } finally {
      setIsLoadingLeads(false);
    }
  };

  useEffect(() => {
    fetchDashboardStats();
    fetchPending();
    fetchRecentLeads();

    const handleUpdate = () => {
      fetchDashboardStats();
      fetchPending();
      fetchRecentLeads();
    };

    window.addEventListener("csd_approvals_updated", handleUpdate);
    return () => window.removeEventListener("csd_approvals_updated", handleUpdate);
  }, []);

  // Handle Approve (Level-1 Manager Approve -> Forwards to Super Admin)
  const handleApprove = async (item) => {
    const res = await discountApprovalApi.takeApprovalAction(item.id, "approve");
    showToast(
      res?.message || `Discount approved for ${item.customer_name || "Customer"} and forwarded to Admin!`,
      "success"
    );
    setPendingApprovals((prev) => prev.filter((a) => a.id !== item.id));
    fetchDashboardStats();
  };

  // Handle Reject
  const handleReject = async (item) => {
    const res = await discountApprovalApi.takeApprovalAction(item.id, "reject");
    showToast(res?.message || `Rejected discount request for ${item.customer_name || "Customer"}.`, "warning");
    setPendingApprovals((prev) => prev.filter((a) => a.id !== item.id));
    fetchDashboardStats();
  };

  // Handle Price Revision Approve / Reject from Dashboard
  const handlePriceApprovalAction = async (deal, action) => {
    try {
      if (action === "Approve") {
        const res = await dealApi.approvePriceRevision(deal.id);
        showToast(res?.message || "Price change approved and forwarded to Admin!", "success");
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

  const kpis = stats?.kpis || {};
  const pipeline = stats?.pipeline || {};
  const upcomingDeliveries = stats?.upcoming_deliveries || [];
  const upcomingFollowUps = stats?.upcoming_follow_ups || [];

  return (
    <div className="container-fluid px-0 pb-5">
      {/* ----------------------------------------------------
          1. HEADER: PERFORMANCE OVERVIEW
          ---------------------------------------------------- */}
      <div className="mb-3">
        <span
          className="text-muted fw-bold text-uppercase small sales-manager-dashboard-text"
        >
          PERFORMANCE OVERVIEW
        </span>
      </div>

      {/* ----------------------------------------------------
          2. TOP STAT CARDS (Same 5 Cards as Admin Dashboard)
          ---------------------------------------------------- */}
      <div className="row g-3 mb-4 row-cols-2 row-cols-sm-3 row-cols-md-4 row-cols-xl">
        {/* Card 1: TOTAL INQUIRIES */}
        <div className="col">
          <Link
            href={`${basePath}/leads?status=all`}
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
            href={`${basePath}/leads?status=New&start_date=${getTodayIsoDate()}&end_date=${getTodayIsoDate()}`}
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
            href={`${basePath}/follow-up?start_date=${getTodayIsoDate()}&end_date=${getTodayIsoDate()}`}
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
            href={`${basePath}/leads?status=Drop,Lost`}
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
        <BookingKpiCards dealsPath={`${basePath}/deals`} kpis={kpis} isLoadingStats={isLoadingStats} />
      </div>

        

      {/* ----------------------------------------------------
          3. MAIN LAYOUT: 2 COLUMNS ON DESKTOP, 1 ON MOBILE
          ---------------------------------------------------- */}
      <div className="row g-4">
        {/* Left Column (Desktop: col-lg-7, col-xl-8) */}
        <div className="col-12 col-lg-7 col-xl-8">
          {/* SECTION: ACTION REQUIRED (Discount Approvals + Update Price Approvals) */}
          <div className="mb-4">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <div
                className="d-flex align-items-center gap-1 fw-bold text-uppercase small sales-manager-dashboard-box"
              >
                <i className="bi bi-exclamation-triangle"></i>
                <span>PENDING APPROVALS ({pendingApprovals.length + priceApprovals.length})</span>
              </div>
              <Link
                href={`${basePath}/leads?status=all`}
                className="text-decoration-none text-muted fw-semibold small ui-text-fs-13"
              >
                View Leads
              </Link>
            </div>

            {isLoadingApprovals ? (
              <div className="card border rounded-4 p-4 text-center text-muted bg-white">
                <CustomLoader variant="inline" className="text-primary me-2" />
                <span>Loading pending approvals...</span>
              </div>
            ) : (
              <div className="d-flex flex-column gap-4">
                {/* 1. Discount Approvals (Latest 3) */}
                <div className="card border rounded-4 p-3 bg-white shadow-sm">
                  <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
                    <div className="d-flex align-items-center gap-2">
                      <span className="fw-bold text-dark small">Discount Approvals</span>
                      <span className="badge bg-danger-subtle text-danger rounded-pill fw-bold">
                        {pendingApprovals.length}
                      </span>
                    </div>
                    <Link href={`${basePath}/discount-approvals`} className="btn btn-sm btn-outline-primary py-1 px-2">
                      View All
                    </Link>
                  </div>

                  {pendingApprovals.length === 0 ? (
                    <div className="text-muted small py-2 text-center">
                      No pending discount approvals.
                    </div>
                  ) : (
                    <div className="d-flex flex-column gap-3">
                      {pendingApprovals.slice(0, 3).map((item) => (
                        <div
                          key={item.id}
                          className="card rounded-4 p-3 bg-white shadow-xs sales-manager-dashboard-box-2"
                        >
                          {/* Header Row */}
                          <div className="d-flex align-items-start justify-content-between mb-1">
                            <div>
                              <h5 className="fw-bold text-dark mb-0 fs-6">{item.customer_name}</h5>
                              <div className="text-secondary small d-flex align-items-center gap-1 mt-1">
                                <i className="bi bi-car-front"></i>
                                <span>{item.vehicle_name}</span>
                                {item.customer_phone && <span className="ms-2 text-muted">({item.customer_phone})</span>}
                              </div>
                            </div>
                            <span
                              className="badge fw-bold px-2 py-1 rounded-1 sales-manager-dashboard-text-2"
                            >
                              {item.deal_number ? `DEAL ${item.deal_number}` : "DISCOUNT REQ"}
                            </span>
                          </div>

                          {/* Subtitle / Rep Meta */}
                          <div className="d-flex align-items-center justify-content-between text-muted small mb-2 ui-box-fs-12-2">
                            <span>Rep: {item.requested_by_name || "Sales Executive"}</span>
                            <span>
                              {item.created_at
                                ? formatDateDDMMYYYY(item.created_at)
                                : "Today"}
                            </span>
                          </div>

                          {/* 3-Discount Breakdown Box (Cash, Accessories, Other) & Net Deal Price */}
                          <div className="rounded-3 p-2 px-3 mb-2 ui-box-bg-bordered-3">
                            <div className="row g-2 text-center mb-1">
                              <div className="col-4">
                                <span className="text-muted d-block ui-text-fs-11-3">Cash Disc.</span>
                                <span className="fw-bold text-dark small">₹{Number(item.cash_discount || 0).toLocaleString("en-IN")}</span>
                              </div>
                              <div className="col-4 border-start border-end">
                                <span className="text-muted d-block ui-text-fs-11-3">Accessories Disc.</span>
                                <span className="fw-bold text-dark small">{formatAccessoriesDisplay(item.accessories_discount)}</span>
                              </div>
                              <div className="col-4">
                                <span className="text-muted d-block ui-text-fs-11-3">Other Disc.</span>
                                <span className="fw-bold text-dark small">₹{Number(item.other_discount || 0).toLocaleString("en-IN")}</span>
                              </div>
                            </div>
                            <div className="d-flex align-items-center justify-content-between pt-2 mt-1 border-top text-center">
                              <div className={item.proposed_price ? "" : "w-100 text-center"}>
                                <span className="text-muted d-block small ui-text-fs-12">
                                  Total Discount
                                </span>
                                <span className="fw-bold text-danger fs-6">
                                  ₹{Number(item.discount_amount || 0).toLocaleString("en-IN")}
                                </span>
                              </div>
                              {item.proposed_price !== null && item.proposed_price !== undefined && (
                                <>
                                  <div className="sales-manager-dashboard-box-3"></div>
                                  <div>
                                    <span className="text-muted d-block small ui-text-fs-12">
                                      Net Deal Price
                                    </span>
                                    <span className="fw-bolder text-success fs-6">
                                      ₹{Number(item.proposed_price).toLocaleString("en-IN")}
                                    </span>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Reason / Notes */}
                          {item.reason && (
                            <div className="p-2 mb-3 rounded-2 bg-light text-muted small ui-box-fs-12-2">
                              <i className="bi bi-chat-left-quote me-1 text-primary"></i>
                              <strong>Reason:</strong> {item.reason}
                            </div>
                          )}

                          {/* Action Buttons: Reject & Approve */}
                          <div className="d-flex gap-2">
                            <button
                              type="button"
                              className="btn flex-fill bg-white border py-2 fw-semibold shadow-sm sales-manager-dashboard-btn"
                              onClick={() => handleReject(item)}
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              className="btn flex-fill text-white py-2 fw-semibold shadow-sm sales-manager-dashboard-btn-2"
                              onClick={() => handleApprove(item)}
                            >
                              Approve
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
                    <Link href={`${basePath}/price-approvals`} className="btn btn-sm btn-outline-primary py-1 px-2">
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
                                className="btn flex-fill bg-white border py-2 fw-semibold shadow-sm sales-manager-dashboard-btn"
                                onClick={() => handlePriceApprovalAction(deal, "Reject")}
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                className="btn flex-fill text-white py-2 fw-semibold shadow-sm sales-manager-dashboard-btn-2"
                                onClick={() => handlePriceApprovalAction(deal, "Approve")}
                              >
                                Approve
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* SECTION: SALES PIPELINE (Matching Admin Pipeline Outcome Stages) */}
          <div className="mb-4">
            <span
              className="text-muted fw-bold text-uppercase small d-block mb-2 sales-manager-dashboard-text-3"
            >
              SALES PIPELINE
            </span>

            <div className="card border rounded-4 p-4 bg-white shadow-sm mb-0">
              <div className="row g-3 text-center">
                {/* 1: Interested */}
                <div className="col-4 col-sm-4 col-md-2">
                  <Link href={`${basePath}/follow-up?outcome=Interested%20%2F%20Call%20Back`} className="text-decoration-none text-dark d-block">
                    <div
                      className="d-flex align-items-center justify-content-center mx-auto mb-2 text-white fw-bold shadow-sm sales-manager-dashboard-box-4"
                    >
                      {isLoadingStats ? "..." : (pipeline.interested ?? 0)}
                    </div>
                    <span className="fw-bold small text-dark d-block text-truncate ui-text-fs-13">
                      Interested
                    </span>
                  </Link>
                </div>

                {/* 2: Delivered */}
                <div className="col-4 col-sm-4 col-md-2">
                  <Link href={`${basePath}/follow-up?outcome=Delivered`} className="text-decoration-none text-dark d-block">
                    <div
                      className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm sales-manager-dashboard-box-5"
                    >
                      {isLoadingStats ? "..." : (pipeline.delivered ?? 0)}
                    </div>
                    <span className="fw-bold small text-secondary d-block text-truncate ui-text-fs-13">
                      Delivered
                    </span>
                  </Link>
                </div>

                {/* 3: Negotiation */}
                <div className="col-4 col-sm-4 col-md-2">
                  <Link href={`${basePath}/follow-up?outcome=Negotiation%20%2F%20Price%20Discussion`} className="text-decoration-none text-dark d-block">
                    <div
                      className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm sales-manager-dashboard-box-5"
                    >
                      {isLoadingStats ? "..." : (pipeline.negotiation ?? 0)}
                    </div>
                    <span className="fw-bold small text-secondary d-block text-truncate ui-text-fs-13">
                      Negotiation
                    </span>
                  </Link>
                </div>

                {/* 4: Not Reachable */}
                <div className="col-4 col-sm-4 col-md-2">
                  <Link href={`${basePath}/follow-up?outcome=Not%20Reachable%20%2F%20Busy`} className="text-decoration-none text-dark d-block">
                    <div
                      className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm sales-manager-dashboard-box-6"
                    >
                      {isLoadingStats ? "..." : (pipeline.not_reachable ?? 0)}
                    </div>
                    <span className="fw-bold small text-secondary d-block text-truncate ui-text-fs-13">
                      Not Reachable
                    </span>
                  </Link>
                </div>

                {/* 5: Lost Lead */}
                <div className="col-4 col-sm-4 col-md-2">
                  <Link href={`${basePath}/follow-up?outcome=Lost%20to%20Competitor%20%2F%20Lost%20of%20Lead`} className="text-decoration-none text-dark d-block">
                    <div
                      className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm sales-manager-dashboard-box-7"
                    >
                      {isLoadingStats ? "..." : (pipeline.lost ?? 0)}
                    </div>
                    <span className="fw-bold small text-danger d-block text-truncate ui-text-fs-13">
                      Lost Lead
                    </span>
                  </Link>
                </div>

                {/* 6: Booking Done */}
                <div className="col-4 col-sm-4 col-md-2">
                  <Link href={`${basePath}/follow-up?outcome=Booking%20Done`} className="text-decoration-none text-dark d-block">
                    <div
                      className="d-flex align-items-center justify-content-center mx-auto mb-2 border fw-bold shadow-sm sales-manager-dashboard-box-8"
                    >
                      {isLoadingStats ? "..." : (pipeline.deal_won ?? 0)}
                    </div>
                    <span className="fw-bold small d-block text-truncate ui-text-fs-13-color">
                      Booking Done
                    </span>
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: ACTIVE REQUIREMENTS (Latest 4 Leads) */}
          <div className="mb-4">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small sales-manager-dashboard-text-3"
              >
                ACTIVE REQUIREMENTS
              </span>
              <Link
                href={`${basePath}/leads?status=all`}
                className="text-decoration-none text-muted fw-semibold small ui-text-fs-13"
              >
                View All
              </Link>
            </div>

            {isLoadingLeads ? (
              <div className="card border rounded-4 p-4 text-center text-muted bg-white">
                <CustomLoader variant="inline" className="text-primary me-2" />
                Loading latest requirements...
              </div>
            ) : recentLeads.length === 0 ? (
              <div className="card border rounded-4 p-4 text-center text-muted bg-white">
                <p className="mb-0 fw-semibold">No active leads found.</p>
              </div>
            ) : (
              <div className="d-flex flex-column gap-3">
                {recentLeads.map((lead) => (
                  <div key={lead.id} className="card border rounded-4 p-3 bg-white shadow-sm">
                    <div className="d-flex align-items-center justify-content-between mb-1">
                      <span className="text-muted small ui-box-fs-12">
                        REQ-{lead.id}
                      </span>
                      <span
                        className="badge fw-semibold px-2 py-1 rounded-1 sales-manager-dashboard-text-4"
                      >
                        {lead.status_name ? lead.status_name.toUpperCase() : "NEW LEAD"}
                      </span>
                    </div>

                    <h6 className="fw-bold text-dark mb-1 fs-6">{lead.name}</h6>

                    <div className="d-flex align-items-center gap-2 text-secondary small mb-1 ui-text-fs-13">
                      <i className="bi bi-car-front"></i>
                      <span>{lead.model_variant || lead.model_name || lead.brand_name || "General Inquiry"}</span>
                    </div>

                    <div className="d-flex align-items-center gap-2 text-secondary small mb-2 ui-text-fs-13">
                      <i className="bi bi-geo-alt"></i>
                      <span>{lead.city || lead.state || "Location Pending"}</span>
                      {lead.phone && <span className="text-muted ms-1">• {lead.phone}</span>}
                    </div>

                    <div className="d-flex align-items-center justify-content-between text-muted small pt-2 border-top sales-manager-dashboard-box-9">
                      <span>Rep: {lead.assigned_user_name || lead.assigned_to_display || "Sales Representative"}</span>
                      <span>
                        {lead.created_at
                          ? formatDateDDMMYYYY(lead.created_at)
                          : "Recent"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (Desktop: col-lg-5, col-xl-4) */}
        <div className="col-12 col-lg-5 col-xl-4">
          {/* SECTION: UPCOMING FOLLOW-UPS (Next 7 Days) */}
          <div className="mb-4">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small sales-manager-dashboard-text-3"
              >
                UPCOMING FOLLOW-UPS (NEXT 7 DAYS)
              </span>
              <Link
                href={`${basePath}/follow-up?tab=upcoming`}
                className="text-decoration-none text-muted fw-semibold small ui-text-fs-13"
              >
                View All
              </Link>
            </div>

            <div className="card border rounded-4 p-3 bg-white shadow-sm">
              {isLoadingStats ? (
                <div className="text-center py-3 text-muted small">
                  <CustomLoader variant="inline" className="text-primary me-2" />
                  Loading upcoming follow-ups...
                </div>
              ) : upcomingFollowUps.length === 0 ? (
                <div className="text-center py-3 text-muted small">
                  No upcoming follow-ups in the next 7 days.
                </div>
              ) : (
                upcomingFollowUps.map((item, idx) => (
                  <React.Fragment key={item.id || idx}>
                    <div className="py-2 d-flex align-items-start justify-content-between gap-2">
                      <div>
                        <h6 className="fw-bold text-dark mb-0 fs-6">{item.customer_name}</h6>
                        <div className="d-flex align-items-center gap-2 text-secondary small mt-1 ui-text-fs-13">
                          <i className="bi bi-car-front"></i>
                          <span>{item.vehicle || "Vehicle"}</span>
                        </div>
                        <div className="d-flex align-items-center gap-2 text-muted small mt-1 ui-box-fs-12-2 flex-wrap">
                          {item.phone && (
                            <span>
                              <i className="bi bi-telephone me-1"></i>
                              {item.phone}
                            </span>
                          )}
                          <span>
                            <i className="bi bi-person me-1"></i>
                            {item.rep || "Sales Representative"}
                          </span>
                        </div>
                      </div>
                      <span
                        className="badge fw-bold px-2 py-1 rounded-1 ui-text-fs-11-spaced text-nowrap"
                        style={{ backgroundColor: "#EFF6FF", color: "#2563EB" }}
                      >
                        {item.next_follow_up_date
                          ? formatDateDDMMYYYY(item.next_follow_up_date)
                          : "Scheduled"}
                      </span>
                    </div>
                    {idx < upcomingFollowUps.length - 1 && (
                      <hr className="my-2 ui-divider-bordered" />
                    )}
                  </React.Fragment>
                ))
              )}
            </div>
          </div>

          {/* SECTION: UPCOMING DELIVERIES (Dynamic Delivery Data as done in Admin) */}
          <div className="mb-4">
            <span
              className="text-muted fw-bold text-uppercase small d-block mb-2 sales-manager-dashboard-text-3"
            >
              UPCOMING DELIVERIES
            </span>

            <div className="card border rounded-4 p-3 bg-white shadow-sm">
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
                        <h6 className="fw-bold text-dark mb-0 fs-6">{item.customer_name}</h6>
                        <div className="d-flex align-items-center gap-2 text-secondary small mt-1 ui-text-fs-13">
                          <i className="bi bi-car-front"></i>
                          <span>{item.vehicle || item.detail || "Vehicle"}</span>
                        </div>
                        <div className="d-flex align-items-center gap-2 text-muted small mt-1 ui-box-fs-12-2">
                          <i className="bi bi-calendar-event"></i>
                          <span>{item.delivery_time || item.detail || "Scheduled Delivery"}</span>
                        </div>
                      </div>
                      <span
                        className="badge fw-bold px-2 py-1 rounded-1 ui-text-fs-11-spaced"
                        style={{ backgroundColor: item.badge_bg || "#ECFDF5", color: item.badge_color || "#16A34A" }}
                      >
                        {item.status_label || "READY"}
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

          {/* SECTION: QUICK ACTIONS (Leads, Follow-Up, Quotation, Deals) */}
          <div className="mb-4">
            <span
              className="text-muted fw-bold text-uppercase small d-block mb-2 sales-manager-dashboard-text-3"
            >
              QUICK ACTIONS
            </span>

            <div className="row g-2">
              {/* Action 1: Leads Page */}
              <div className="col-6">
                <Link
                  href={`${basePath}/leads`}
                  className="btn w-100 card border rounded-3 p-3 bg-white shadow-sm text-center d-flex flex-column align-items-center justify-content-center gap-2 text-decoration-none sales-manager-dashboard-link"
                >
                  <i className="bi bi-person-lines-fill fs-5 text-dark"></i>
                  <span className="fw-semibold text-dark small ui-box-fs-12-2">
                    Inquiries Pipeline
                  </span>
                </Link>
              </div>

              {/* Action 2: Follow-Up Page */}
              <div className="col-6">
                <Link
                  href={`${basePath}/follow-up`}
                  className="btn w-100 card border rounded-3 p-3 bg-white shadow-sm text-center d-flex flex-column align-items-center justify-content-center gap-2 text-decoration-none sales-manager-dashboard-link"
                >
                  <i className="bi bi-telephone-outbound fs-5 text-dark"></i>
                  <span className="fw-semibold text-dark small ui-box-fs-12-2">
                    Follow-Ups
                  </span>
                </Link>
              </div>

              {/* Action 3: Quotation Page */}
              <div className="col-6">
                <Link
                  href={`${basePath}/quotation`}
                  className="btn w-100 card border rounded-3 p-3 bg-white shadow-sm text-center d-flex flex-column align-items-center justify-content-center gap-2 text-decoration-none sales-manager-dashboard-link"
                >
                  <i className="bi bi-file-earmark-text fs-5 text-dark"></i>
                  <span className="fw-semibold text-dark small ui-box-fs-12-2">
                    Quotations
                  </span>
                </Link>
              </div>

              {/* Action 4: Deals Page */}
              <div className="col-6">
                <Link
                  href={`${basePath}/deals`}
                  className="btn w-100 card border rounded-3 p-3 bg-white shadow-sm text-center d-flex flex-column align-items-center justify-content-center gap-2 text-decoration-none sales-manager-dashboard-link"
                >
                  <i className="bi bi-trophy fs-5 text-dark"></i>
                  <span className="fw-semibold text-dark small ui-box-fs-12-2">
                    Deals & Bookings
                  </span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
