"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import dealApi from "@/services/dealApi";
import { formatIndianCurrency } from "@/utils/numberToWords";
import { getAuthenticatedUser, normalizeRole } from "@/utils/auth";
import CustomLoader from "@/components/common/CustomLoader";

export default function InvoiceApprovalsPage() {
  const { showToast } = useToast();

  const [payments, setPayments] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [actioningId, setActioningId] = useState(null);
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
  const isAccountantUser = ["accountant", "accounts", "accounts_manager", "cashier"].includes(userRole);
  const targetStage = isAdminUser ? "admin_pending" : isAccountantUser ? "accountant_pending" : "";
  const basePath = isAccountantUser ? "/accountant" : "/admin";

  const fetchPendingInvoices = useCallback(async () => {
    if (!targetStage) {
      setPayments([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await dealApi.getPayments({
        approval_stage: targetStage,
        per_page: 200,
      });
      const list = Array.isArray(res?.data) ? res.data : [];
      setPayments(list);
    } catch (err) {
      console.error("Failed to fetch invoice approvals:", err);
      showToast("Failed to load pending invoice approvals.", "error");
      setPayments([]);
    } finally {
      setIsLoading(false);
    }
  }, [targetStage, showToast]);

  useEffect(() => {
    fetchPendingInvoices();
    const handleUpdate = () => fetchPendingInvoices();
    window.addEventListener("csd_deals_updated", handleUpdate);
    return () => window.removeEventListener("csd_deals_updated", handleUpdate);
  }, [fetchPendingInvoices]);

  const filteredPayments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter((p) => {
      const dealNo = String(p.deal?.deal_number || "").toLowerCase();
      const custName = String(p.deal?.customer_name || p.lead?.name || "").toLowerCase();
      const phone = String(p.deal?.customer_phone || p.lead?.phone || "").toLowerCase();
      const invNo = String(p.invoice_no || p.receipt_number || "").toLowerCase();
      const sender = String(p.recorded_by_name || p.recorded_by?.name || "").toLowerCase();
      return (
        dealNo.includes(q) ||
        custName.includes(q) ||
        phone.includes(q) ||
        invNo.includes(q) ||
        sender.includes(q)
      );
    });
  }, [payments, searchTerm]);

  const handleApprove = async (payment) => {
    setActioningId(payment.id);
    try {
      const res = await dealApi.approveInvoicePayment(payment.id);
      showToast(res?.message || "Invoice approved!", "success");
      setPayments((prev) => prev.filter((item) => item.id !== payment.id));
    } catch (err) {
      showToast(err.response?.data?.message || "Failed to approve invoice.", "error");
    } finally {
      setActioningId(null);
    }
  };

  const handleReject = async (payment) => {
    setActioningId(payment.id);
    try {
      const res = await dealApi.rejectInvoicePayment(payment.id, "Invoice rejected");
      showToast(res?.message || "Invoice rejected.", "info");
      setPayments((prev) => prev.filter((item) => item.id !== payment.id));
    } catch (err) {
      showToast(err.response?.data?.message || "Failed to reject invoice.", "error");
    } finally {
      setActioningId(null);
    }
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
                  <Link href={`${basePath}/invoice`} className="text-decoration-none">
                    Generate Invoice
                  </Link>
                </li>
                <li className="breadcrumb-item active">Invoice Approvals</li>
              </ol>
            </nav>
            <h1 className="page-title mb-0">Generate Invoice Approvals</h1>
            <p className="text-muted small mb-0">
              {isAdminUser
                ? "Final Super Admin approval queue for generated invoices (approved by Accountant)."
                : "Generated invoices awaiting Accountant review before forwarding to Super Admin."}
            </p>
          </div>
          <div className="d-flex align-items-center gap-2">
            <Link href={`${basePath}/invoice`} className="btn btn-outline-secondary btn-sm fw-semibold">
              <i className="bi bi-receipt-cutoff me-1"></i> Back to Generate Invoice
            </Link>
            <button
              type="button"
              className="btn btn-primary btn-sm fw-semibold"
              onClick={fetchPendingInvoices}
              disabled={isLoading}
            >
              <i className="bi bi-arrow-clockwise me-1"></i> Refresh
            </button>
          </div>
        </div>

        {/* KPI Card */}
        <div className="row g-3 mb-4">
          <div className="col-md-4">
            <div className="card stat-card h-100">
              <div className="stat-card-header">
                <span className="stat-card-title">Pending Invoice Approvals</span>
                <div className="stat-icon-box warning">
                  <i className="bi bi-hourglass-split"></i>
                </div>
              </div>
              <div className="stat-card-value">{filteredPayments.length} Invoices</div>
              <span className="text-warning small fw-semibold">
                {isAdminUser ? "Awaiting Final Admin Action" : "Awaiting Accountant Review"}
              </span>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="card border-0 shadow-sm rounded-4">
          <div className="card-header bg-white border-bottom py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
            <h6 className="fw-bold mb-0">
              Pending Invoice Requests ({filteredPayments.length})
            </h6>
            <div className="input-group input-group-sm" style={{ maxWidth: "300px" }}>
              <span className="input-group-text bg-light border-end-0">
                <i className="bi bi-search text-muted"></i>
              </span>
              <input
                type="text"
                className="form-control border-start-0"
                placeholder="Search invoice, customer, sender..."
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
                  <th>Invoice &amp; Date</th>
                  <th>Deal &amp; Customer</th>
                  <th>Payment Mode &amp; Ref</th>
                  <th>Amount</th>
                  <th>Requested By</th>
                  <th>Stage</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="text-center py-5">
                      <CustomLoader variant="inline" />
                      <div className="text-muted small mt-2">Loading pending invoice approvals...</div>
                    </td>
                  </tr>
                ) : filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-5 text-muted">
                      <i className="bi bi-check2-circle fs-2 text-success d-block mb-2"></i>
                      No pending invoice approval requests right now.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p, idx) => {
                    const senderName = p.recorded_by_name || p.recorded_by?.name || "Staff";
                    const senderRole = p.recorded_by?.role || "";
                    const custName = p.deal?.customer_name || p.lead?.name || "Customer";
                    const custPhone = p.deal?.customer_phone || p.lead?.phone || "-";
                    const dealNo = p.deal?.deal_number || "-";
                    const modelVar = p.deal?.model_variant || "";

                    return (
                      <tr key={p.id}>
                        <td className="text-center fw-semibold text-muted">{idx + 1}</td>
                        <td className="text-center" onClick={(e) => e.stopPropagation()}>
                          <div className="dropdown position-relative d-inline-block action-menu-container">
                            <button
                              type="button"
                              className="btn btn-sm btn-light border rounded-circle shadow-none p-0 d-inline-flex align-items-center justify-content-center"
                              style={{ width: "32px", height: "32px" }}
                              title="Actions"
                              disabled={actioningId === p.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (activeActionMenu?.id === p.id) {
                                  setActiveActionMenu(null);
                                } else {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setActiveActionMenu({
                                    id: p.id,
                                    top: rect.bottom + 4,
                                    left: rect.left,
                                  });
                                }
                              }}
                            >
                              {actioningId === p.id ? (
                                <CustomLoader variant="inline" />
                              ) : (
                                <i className="bi bi-three-dots-vertical fs-6 text-dark"></i>
                              )}
                            </button>

                            {activeActionMenu?.id === p.id && (
                              <div
                                className="dropdown-menu show shadow-lg border rounded-3 p-1 text-start"
                                style={{
                                  position: "fixed",
                                  top: `${activeActionMenu.top}px`,
                                  left: `${activeActionMenu.left}px`,
                                  zIndex: 1055,
                                  minWidth: "160px",
                                }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small rounded-2 text-success fw-semibold"
                                  disabled={actioningId === p.id}
                                  onClick={() => {
                                    setActiveActionMenu(null);
                                    handleApprove(p);
                                  }}
                                >
                                  <i className="bi bi-check-lg"></i>
                                  <span>Approve</span>
                                </button>
                                <button
                                  type="button"
                                  className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small rounded-2 text-danger fw-semibold"
                                  disabled={actioningId === p.id}
                                  onClick={() => {
                                    setActiveActionMenu(null);
                                    handleReject(p);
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
                          <div className="fw-bold text-primary font-monospace small">
                            {p.invoice_no || p.receipt_number}
                          </div>
                          <div className="text-muted ui-text-fs-11">{p.payment_date || "-"}</div>
                        </td>
                        <td>
                          {(() => {
                            const leadId = p.deal?.lead_id || p.lead_id || p.lead?.id;
                            const leadHref = leadId ? `${isAccountantUser ? "/admin" : basePath}/leads/${leadId}` : null;
                            return leadHref ? (
                              <Link
                                href={leadHref}
                                className="fw-semibold text-dark text-decoration-none d-inline-flex align-items-center gap-1"
                                title="View Lead Details"
                              >
                                <span className="text-primary">{custName}</span>
                                <i className="bi bi-box-arrow-up-right text-primary" style={{ fontSize: "11px" }}></i>
                              </Link>
                            ) : (
                              <div className="fw-semibold text-dark">{custName}</div>
                            );
                          })()}
                          <div className="text-muted small">
                            {dealNo} • {custPhone}
                          </div>
                          {modelVar && <div className="text-muted ui-text-fs-11">{modelVar}</div>}
                        </td>
                        <td>
                          <span className="badge bg-light text-dark border text-uppercase">
                            {String(p.payment_mode || "upi").replace(/_/g, " ")}
                          </span>
                          <div className="text-muted ui-text-fs-11 mt-1">
                            {p.transaction_reference || p.received_by || "-"}
                          </div>
                        </td>
                        <td>
                          <div className="fw-bold text-success">
                            ₹{formatIndianCurrency(p.amount || 0)}
                          </div>
                          <div className="text-muted ui-text-fs-11 text-capitalize">
                            {String(p.payment_type || "").replace(/_/g, " ")}
                          </div>
                        </td>
                        <td>
                          <div className="fw-semibold text-dark small">
                            <i className="bi bi-person-fill text-primary me-1"></i>
                            {senderName}
                          </div>
                          {senderRole && <div className="text-muted ui-text-fs-11">{senderRole}</div>}
                        </td>
                        <td>
                          <span className="badge bg-warning text-dark">
                            {p.approval_stage === "accountant_pending"
                              ? "Accountant Pending"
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
    </AdminLayout>
  );
}
