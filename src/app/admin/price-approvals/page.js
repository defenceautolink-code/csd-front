"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import dealApi from "@/services/dealApi";
import { formatIndianCurrency } from "@/utils/numberToWords";
import { getAuthenticatedUser, normalizeRole } from "@/utils/auth";
import { PRICE_BREAKDOWN_FIELDS, normalizePriceBreakdown } from "@/utils/priceBreakdown";
import CustomLoader from "@/components/common/CustomLoader";

export default function PriceApprovalsPage() {
  const { showToast } = useToast();

  const [deals, setDeals] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [actioningId, setActioningId] = useState(null);
  const [viewBreakupDeal, setViewBreakupDeal] = useState(null);
  const [activeActionMenu, setActiveActionMenu] = useState(null);

  useEffect(() => {
    const handleDocClick = (e) => {
      if (e.target && e.target.closest && e.target.closest(".action-menu-container")) {
        return;
      }
      setActiveActionMenu(null);
    };
    const handleScroll = () => setActiveActionMenu(null);
    document.addEventListener("click", handleDocClick);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("click", handleDocClick);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, []);

  const userRole = useMemo(() => normalizeRole(getAuthenticatedUser()?.role), []);
  const isAdminUser = userRole === "super_admin" || userRole === "admin";
  const isManagerUser = userRole === "sales_manager" || userRole === "manager";
  const targetStage = isAdminUser ? "admin_pending" : isManagerUser ? "manager_pending" : "";
  const basePath = isManagerUser ? "/sales-manager" : "/admin";

  const fetchPendingApprovals = useCallback(async () => {
    if (!targetStage) {
      setDeals([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await dealApi.getDeals({
        price_revision_status: targetStage,
        per_page: 200,
      });
      if (res?.status && Array.isArray(res.data)) {
        setDeals(res.data);
      } else {
        setDeals([]);
      }
    } catch (err) {
      console.error("Failed to fetch price approvals:", err);
      showToast("Failed to load pending price approvals.", "error");
      setDeals([]);
    } finally {
      setIsLoading(false);
    }
  }, [targetStage, showToast]);

  useEffect(() => {
    fetchPendingApprovals();
    const handleUpdate = () => fetchPendingApprovals();
    window.addEventListener("csd_deals_updated", handleUpdate);
    return () => window.removeEventListener("csd_deals_updated", handleUpdate);
  }, [fetchPendingApprovals]);

  const filteredDeals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return deals;
    return deals.filter((d) => {
      const reqBy = String(d.pending_price_breakdown?.requested_by_name || "").toLowerCase();
      return (
        String(d.deal_number || "").toLowerCase().includes(q) ||
        String(d.customer_name || "").toLowerCase().includes(q) ||
        String(d.customer_phone || "").toLowerCase().includes(q) ||
        String(d.model_variant || "").toLowerCase().includes(q) ||
        reqBy.includes(q)
      );
    });
  }, [deals, searchTerm]);

  const handleApprove = async (deal) => {
    setActioningId(deal.id);
    try {
      const res = await dealApi.approvePriceRevision(deal.id);
      showToast(res?.message || "Price change approved!", "success");
      setDeals((prev) => prev.filter((item) => item.id !== deal.id));
      if (viewBreakupDeal?.id === deal.id) setViewBreakupDeal(null);
    } catch (err) {
      showToast(err.response?.data?.message || "Failed to approve price change.", "error");
    } finally {
      setActioningId(null);
    }
  };

  const handleReject = async (deal) => {
    setActioningId(deal.id);
    try {
      const res = await dealApi.rejectPriceRevision(deal.id, "Price change rejected");
      showToast(res?.message || "Price change rejected.", "info");
      setDeals((prev) => prev.filter((item) => item.id !== deal.id));
      if (viewBreakupDeal?.id === deal.id) setViewBreakupDeal(null);
    } catch (err) {
      showToast(err.response?.data?.message || "Failed to reject price change.", "error");
    } finally {
      setActioningId(null);
    }
  };

  const getChangedHeadsSummary = (deal) => {
    const current = normalizePriceBreakdown(deal.price_breakdown, deal.total_amount);
    const next = normalizePriceBreakdown(
      deal.pending_price_breakdown?.breakdown,
      deal.pending_price_breakdown?.total_amount ?? deal.total_amount
    );
    return PRICE_BREAKDOWN_FIELDS.filter(
      ({ key }) => Math.abs((Number(current[key]) || 0) - (Number(next[key]) || 0)) > 0.01
    ).map(({ key, label }) => ({
      key,
      label: label.replace(" (₹)", ""),
      from: Number(current[key]) || 0,
      to: Number(next[key]) || 0,
    }));
  };

  return (
    <AdminLayout>
      <div className="container-fluid py-3">
        {/* Header */}
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
          <div>
            <nav aria-label="breadcrumb">
              <ol className="breadcrumb mb-1 small">
                <li className="breadcrumb-item">
                  <Link href={`${basePath}/dashboard`} className="text-decoration-none">
                    Home
                  </Link>
                </li>
                <li className="breadcrumb-item">
                  <Link href={`${basePath}/deals`} className="text-decoration-none">
                    Deals &amp; Bookings
                  </Link>
                </li>
                <li className="breadcrumb-item active">Price Approvals</li>
              </ol>
            </nav>
            <h1 className="page-title mb-0">Deal Price Approvals</h1>
            <p className="text-muted small mb-0">
              {isAdminUser
                ? "Final Super Admin approval queue for post-deal price revisions."
                : "Team price revision requests awaiting your Sales Manager approval before going to Super Admin."}
            </p>
          </div>
          <div className="d-flex align-items-center gap-2">
            <Link href={`${basePath}/deals`} className="btn btn-outline-secondary btn-sm fw-semibold">
              <i className="bi bi-trophy me-1"></i> Back to Deals &amp; Bookings
            </Link>
            <button
              type="button"
              className="btn btn-primary btn-sm fw-semibold"
              onClick={fetchPendingApprovals}
              disabled={isLoading}
            >
              <i className="bi bi-arrow-clockwise me-1"></i> Refresh
            </button>
          </div>
        </div>

        {/* Summary Card + Search */}
        <div className="row g-3 mb-4">
          <div className="col-md-4">
            <div className="card stat-card h-100">
              <div className="stat-card-header">
                <span className="stat-card-title">Pending Price Approvals</span>
                <div className="stat-icon-box warning">
                  <i className="bi bi-hourglass-split"></i>
                </div>
              </div>
              <div className="stat-card-value">{filteredDeals.length} Requests</div>
              <span className="text-warning small fw-semibold">
                {isAdminUser ? "Awaiting Final Admin Action" : "Awaiting Manager Review"}
              </span>
            </div>
          </div>
        </div>

        {/* Deals-Style Table */}
        <div className="card border-0 shadow-sm rounded-4">
          <div className="card-header bg-white border-bottom py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
            <h6 className="fw-bold mb-0">
              Pending Price Revision Requests ({filteredDeals.length})
            </h6>
            <div className="input-group input-group-sm" style={{ maxWidth: "300px" }}>
              <span className="input-group-text bg-light border-end-0">
                <i className="bi bi-search text-muted"></i>
              </span>
              <input
                type="text"
                className="form-control border-start-0"
                placeholder="Search customer, deal no, sender..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light">
                <tr>
                  <th className="text-center" style={{ width: "50px" }}>No</th>
                  <th className="text-center" style={{ width: "65px" }}>Actions</th>
                  <th>Deal &amp; Date</th>
                  <th>Customer</th>
                  <th>Vehicle</th>
                  <th>Requested By &amp; Reason</th>
                  <th>Price Change</th>
                  <th>Stage</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="text-center py-5">
                      <CustomLoader variant="inline" />
                      <div className="text-muted small mt-2">Loading pending price approvals...</div>
                    </td>
                  </tr>
                ) : filteredDeals.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-5 text-muted">
                      <i className="bi bi-check2-circle fs-2 text-success d-block mb-2"></i>
                      No pending price approval requests right now.
                    </td>
                  </tr>
                ) : (
                  filteredDeals.map((deal, idx) => {
                    const currTotal = Number(deal.total_amount || 0);
                    const nextTotal = Number(deal.pending_price_breakdown?.total_amount || currTotal);
                    const diff = nextTotal - currTotal;
                    const changedHeads = getChangedHeadsSummary(deal);
                    const senderName =
                      deal.pending_price_breakdown?.requested_by_name ||
                      deal.sales_executive_name ||
                      "Staff";

                    return (
                      <tr key={deal.id}>
                        <td className="text-center fw-semibold text-muted">{idx + 1}</td>
                        <td className="text-center" onClick={(e) => e.stopPropagation()}>
                          <div className="dropdown position-relative d-inline-block action-menu-container">
                            <button
                              type="button"
                              className="btn btn-sm btn-light border rounded-circle shadow-none p-0 d-inline-flex align-items-center justify-content-center"
                              style={{ width: "32px", height: "32px" }}
                              title="Actions"
                              disabled={actioningId === deal.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (activeActionMenu?.id === deal.id) {
                                  setActiveActionMenu(null);
                                } else {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setActiveActionMenu({
                                    id: deal.id,
                                    top: rect.bottom + 4,
                                    left: rect.left,
                                  });
                                }
                              }}
                            >
                              {actioningId === deal.id ? (
                                <CustomLoader variant="inline" />
                              ) : (
                                <i className="bi bi-three-dots-vertical fs-6 text-dark"></i>
                              )}
                            </button>

                            {activeActionMenu?.id === deal.id && (
                              <div
                                className="dropdown-menu show shadow-lg border rounded-3 p-1 text-start"
                                style={{
                                  position: "fixed",
                                  top: `${activeActionMenu.top}px`,
                                  left: `${activeActionMenu.left}px`,
                                  zIndex: 1055,
                                  minWidth: "165px",
                                }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small rounded-2 text-dark"
                                  onClick={() => {
                                    setActiveActionMenu(null);
                                    setViewBreakupDeal(deal);
                                  }}
                                >
                                  <i className="bi bi-eye text-primary"></i>
                                  <span>View Breakup</span>
                                </button>
                                <button
                                  type="button"
                                  className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small rounded-2 text-success fw-semibold"
                                  disabled={actioningId === deal.id}
                                  onClick={() => {
                                    setActiveActionMenu(null);
                                    handleApprove(deal);
                                  }}
                                >
                                  <i className="bi bi-check-lg"></i>
                                  <span>Approve</span>
                                </button>
                                <button
                                  type="button"
                                  className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small rounded-2 text-danger fw-semibold"
                                  disabled={actioningId === deal.id}
                                  onClick={() => {
                                    setActiveActionMenu(null);
                                    handleReject(deal);
                                  }}
                                >
                                  <i className="bi bi-x-lg"></i>
                                  <span>Reject</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="fw-bold text-primary font-monospace small">{deal.deal_number}</div>
                          <div className="text-muted ui-text-fs-11">
                            {deal.booking_date || "-"}
                          </div>
                        </td>
                        <td>
                          {(() => {
                            const leadId = deal.lead_id || deal.lead?.id;
                            return leadId ? (
                              <Link
                                href={`${basePath}/leads/${leadId}`}
                                className="fw-semibold text-primary text-decoration-none d-inline-flex align-items-center gap-1"
                                title="View Lead Details"
                              >
                                <span>{deal.customer_name}</span>
                                <i className="bi bi-box-arrow-up-right" style={{ fontSize: "11px" }}></i>
                              </Link>
                            ) : (
                              <div className="fw-semibold text-dark">{deal.customer_name}</div>
                            );
                          })()}
                          <div className="text-muted small">{deal.customer_phone || "-"}</div>
                        </td>
                        <td>
                          <div className="fw-semibold small">{deal.model_variant || "-"}</div>
                          <div className="text-muted ui-text-fs-11">{deal.brand_name || ""}</div>
                        </td>
                        <td>
                          <div className="fw-semibold text-dark small">
                            <i className="bi bi-person-fill text-primary me-1"></i>
                            {senderName}
                          </div>
                          {deal.price_revision_reason && (
                            <div className="text-muted ui-text-fs-11">{deal.price_revision_reason}</div>
                          )}
                        </td>
                        <td>
                          <div className="small">
                            <span className="text-muted">Current: ₹{formatIndianCurrency(currTotal)}</span>
                            <br />
                            <span className="fw-bold text-primary">
                              New: ₹{formatIndianCurrency(nextTotal)}
                            </span>{" "}
                            <span className={`badge ${diff >= 0 ? "bg-info-subtle text-dark" : "bg-warning-subtle text-dark"}`}>
                              {diff >= 0 ? `+₹${formatIndianCurrency(diff)}` : `-₹${formatIndianCurrency(Math.abs(diff))}`}
                            </span>
                          </div>
                          {changedHeads.length > 0 && (
                            <div className="text-muted mt-1 ui-text-fs-10">
                              {changedHeads.map((c) => `${c.label}: ₹${formatIndianCurrency(c.from)} → ₹${formatIndianCurrency(c.to)}`).join(" • ")}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="badge bg-warning text-dark">
                            {deal.price_revision_status === "manager_pending"
                              ? "Manager Pending"
                              : "Admin Pending"}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Breakup Comparison Modal */}
      {viewBreakupDeal && (
        <div className="modal-backdrop-custom">
          <div className="modal-dialog-custom modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-custom">
              <h5 className="modal-title-custom text-white mb-0">
                <i className="bi bi-receipt me-2"></i>
                Price Breakdown Comparison — {viewBreakupDeal.deal_number}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => setViewBreakupDeal(null)}
              ></button>
            </div>
            <div className="modal-body-custom">
              <div className="mb-3 small text-muted">
                Customer: <strong className="text-dark">{viewBreakupDeal.customer_name}</strong> • Requested By:{" "}
                <strong className="text-dark">
                  {viewBreakupDeal.pending_price_breakdown?.requested_by_name || viewBreakupDeal.sales_executive_name || "Staff"}
                </strong>
              </div>
              <div className="table-responsive">
                <table className="table table-sm table-bordered align-middle mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Head</th>
                      <th className="text-end">Current (₹)</th>
                      <th className="text-end">Requested (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const curr = normalizePriceBreakdown(viewBreakupDeal.price_breakdown, viewBreakupDeal.total_amount);
                      const next = normalizePriceBreakdown(
                        viewBreakupDeal.pending_price_breakdown?.breakdown,
                        viewBreakupDeal.pending_price_breakdown?.total_amount ?? viewBreakupDeal.total_amount
                      );
                      return PRICE_BREAKDOWN_FIELDS.map(({ key, label }) => {
                        const cVal = Number(curr[key]) || 0;
                        const nVal = Number(next[key]) || 0;
                        const isDiff = Math.abs(cVal - nVal) > 0.01;
                        return (
                          <tr key={key} className={isDiff ? "table-warning" : ""}>
                            <td className="fw-semibold">{label.replace(" (₹)", "")}</td>
                            <td className="text-end">₹{formatIndianCurrency(cVal)}</td>
                            <td className="text-end fw-bold">₹{formatIndianCurrency(nVal)}</td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                  <tfoot className="table-light">
                    <tr>
                      <th>Total Deal Price</th>
                      <th className="text-end">₹{formatIndianCurrency(viewBreakupDeal.total_amount || 0)}</th>
                      <th className="text-end text-primary">
                        ₹{formatIndianCurrency(viewBreakupDeal.pending_price_breakdown?.total_amount || 0)}
                      </th>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
            <div className="modal-footer-custom d-flex justify-content-end gap-2 pt-3">
              <button type="button" className="btn btn-outline-custom" onClick={() => setViewBreakupDeal(null)}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-outline-danger"
                disabled={actioningId === viewBreakupDeal.id}
                onClick={() => handleReject(viewBreakupDeal)}
              >
                Reject
              </button>
              <button
                type="button"
                className="btn btn-success"
                disabled={actioningId === viewBreakupDeal.id}
                onClick={() => handleApprove(viewBreakupDeal)}
              >
                Approve
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
