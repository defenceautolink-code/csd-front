"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import discountApprovalApi from "@/services/discountApprovalApi";
import { formatAccessoriesDisplay, hasAccessoriesValue } from "@/utils/followUpOptions";
import { getAuthenticatedUser, normalizeRole } from "@/utils/auth";
import { formatDateDDMMYYYY } from "@/utils/dateFormat";
import CustomLoader from "@/components/common/CustomLoader";
import Pagination from "@/components/common/Pagination";

export default function DiscountApprovalsPage() {
  const { showToast } = useToast();

  const [approvals, setApprovals] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(15);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 15,
    total: 0,
  });
  const [actioningId, setActioningId] = useState(null);
  const [activeActionMenu, setActiveActionMenu] = useState(null);

  const userRole = useMemo(() => normalizeRole(getAuthenticatedUser()?.role), []);
  const isAdminUser = userRole === "super_admin" || userRole === "admin";
  const isManagerUser = userRole === "sales_manager" || userRole === "manager";
  const basePath = isManagerUser ? "/sales-manager" : "/admin";

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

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

  const fetchPendingDiscounts = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        page: currentPage,
        per_page: perPage,
      };
      if (debouncedSearch) {
        params.search = debouncedSearch;
      }
      const res = await discountApprovalApi.getPendingApprovalsPaginated(params);
      setApprovals(Array.isArray(res?.data) ? res.data : []);
      setPagination(
        res?.pagination || {
          current_page: currentPage,
          last_page: 1,
          per_page: perPage,
          total: Array.isArray(res?.data) ? res.data.length : 0,
        }
      );
    } catch (err) {
      console.error("Failed to fetch discount approvals:", err);
      showToast("Failed to load pending discount approvals.", "error");
      setApprovals([]);
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, perPage, debouncedSearch, showToast]);

  useEffect(() => {
    fetchPendingDiscounts();
    const handleUpdate = () => fetchPendingDiscounts();
    window.addEventListener("csd_approvals_updated", handleUpdate);
    return () => window.removeEventListener("csd_approvals_updated", handleUpdate);
  }, [fetchPendingDiscounts]);

  const handleAction = async (item, action) => {
    if (actioningId) return;
    setActioningId(`${action}-${item.id}`);
    setActiveActionMenu(null);
    try {
      const res = await discountApprovalApi.takeApprovalAction(item.id, action.toLowerCase());
      if (action === "Approve") {
        showToast(
          res?.message ||
            (isManagerUser
              ? `Discount approved for ${item.customer_name || item.name || "Customer"} and forwarded to Admin!`
              : `Approved discount for ${item.customer_name || item.name || "Customer"}!`),
          "success"
        );
      } else {
        showToast(res?.message || `Rejected discount for ${item.customer_name || item.name || "Customer"}.`, "warning");
      }
      fetchPendingDiscounts();
    } catch (err) {
      console.error("Discount approval action error:", err);
      showToast(err?.response?.data?.message || "Failed to process discount approval.", "error");
    } finally {
      setActioningId(null);
    }
  };

  return (
    <AdminLayout>
      <div className="page-body pb-5">
        {/* Header & Breadcrumbs */}
        <div className="page-header-wrapper mb-4">
          <div>
            <ul className="breadcrumb-custom">
              <li className="breadcrumb-item">
                <Link href={`${basePath}/dashboard`} className="text-decoration-none">
                  Dashboard
                </Link>
              </li>
              <li className="breadcrumb-item active">Discount Approvals</li>
            </ul>
            <h1 className="page-title mb-0">Discount Approvals</h1>
            <p className="text-muted small mb-0 mt-1">
              Review and approve or reject pending deal discount requests
            </p>
          </div>
          <div className="d-flex gap-2">
            <Link href={`${basePath}/deals`} className="btn btn-outline-secondary btn-sm fw-semibold">
              <i className="bi bi-trophy me-1"></i> Deals &amp; Bookings
            </Link>
            <button
              type="button"
              className="btn btn-primary btn-sm fw-semibold"
              onClick={fetchPendingDiscounts}
              disabled={isLoading}
            >
              <i className="bi bi-arrow-clockwise me-1"></i> Refresh
            </button>
          </div>
        </div>

        {/* Summary Stat Card */}
        <div className="row g-3 mb-4">
          <div className="col-md-4">
            <div className="card stat-card h-100">
              <div className="stat-card-header">
                <span className="stat-card-title">Pending Discount Approvals</span>
                <div className="stat-icon-box danger">
                  <i className="bi bi-percent"></i>
                </div>
              </div>
              <div className="stat-card-value">{pagination.total || 0} Requests</div>
              <span className="text-danger small fw-semibold">
                {isAdminUser ? "Awaiting Final Admin Action" : "Awaiting Manager Review"}
              </span>
            </div>
          </div>
        </div>

        {/* Deals-Style Table */}
        <div className="card border-0 shadow-sm rounded-4">
          <div className="card-header bg-white border-bottom py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
            <h6 className="fw-bold mb-0">
              Pending Discount Requests ({pagination.total || 0})
            </h6>
            <div className="input-group input-group-sm" style={{ maxWidth: "320px" }}>
              <span className="input-group-text bg-light border-end-0">
                <i className="bi bi-search text-muted"></i>
              </span>
              <input
                type="text"
                className="form-control border-start-0"
                placeholder="Search customer, deal no, vehicle, rep..."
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
                  <th>Requested By &amp; Stage</th>
                  <th>Discount Breakdown</th>
                  <th className="text-end">Net Deal</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="text-center py-5">
                      <CustomLoader variant="inline" className="text-primary me-2" />
                      <span className="text-muted">Loading pending discount approvals...</span>
                    </td>
                  </tr>
                ) : approvals.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-5 text-muted">
                      <i className="bi bi-check-circle-fill text-success fs-3 d-block mb-2"></i>
                      No pending discount approvals found.
                    </td>
                  </tr>
                ) : (
                  approvals.map((item, index) => {
                    const rowNo = (currentPage - 1) * perPage + index + 1;
                    const cashDisc = Number(item.cash_discount || 0);
                    const accDiscRaw = item.accessories_discount ?? "0";
                    const hasAcc = hasAccessoriesValue(accDiscRaw);
                    const otherDisc = Number(item.other_discount || 0);
                    const totalDisc = Number(item.discount_amount || 0);
                    const customerName = item.customer_name || item.name || "Customer";
                    const vehicleName = item.vehicle_name || item.vehicle || "Vehicle";
                    const isBusy = actioningId === `Approve-${item.id}` || actioningId === `Reject-${item.id}`;

                    return (
                      <tr key={item.id}>
                        <td className="text-center text-muted small">{rowNo}</td>
                        <td className="text-center">
                          <div className="dropdown action-menu-container position-relative d-inline-block">
                            <button
                              type="button"
                              className="btn btn-sm btn-light border rounded-circle"
                              style={{ width: "32px", height: "32px" }}
                              disabled={isBusy}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (activeActionMenu?.id === item.id) {
                                  setActiveActionMenu(null);
                                } else {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setActiveActionMenu({
                                    id: item.id,
                                    top: rect.bottom + 4,
                                    left: rect.left,
                                  });
                                }
                              }}
                              aria-label="Actions"
                            >
                              <i className="bi bi-three-dots-vertical"></i>
                            </button>
                            {activeActionMenu?.id === item.id && (
                              <ul
                                className="dropdown-menu show shadow border rounded-3"
                                style={{
                                  position: "fixed",
                                  top: `${activeActionMenu.top}px`,
                                  left: `${activeActionMenu.left}px`,
                                  zIndex: 1055,
                                  minWidth: "185px",
                                }}
                              >
                                <li>
                                  <button
                                    type="button"
                                    className="dropdown-item text-success fw-semibold py-2"
                                    disabled={isBusy}
                                    onClick={() => handleAction(item, "Approve")}
                                  >
                                    <i className="bi bi-check-circle-fill me-2"></i>
                                    {isManagerUser ? "Manager Approve" : "Final Approve"}
                                  </button>
                                </li>
                                <li>
                                  <button
                                    type="button"
                                    className="dropdown-item text-danger fw-semibold py-2"
                                    disabled={isBusy}
                                    onClick={() => handleAction(item, "Reject")}
                                  >
                                    <i className="bi bi-x-circle-fill me-2"></i>
                                    Reject Discount
                                  </button>
                                </li>
                                {item.lead_id && (
                                  <li>
                                    <Link
                                      href={`${basePath}/leads/${item.lead_id}`}
                                      className="dropdown-item text-dark py-2"
                                      onClick={() => setActiveActionMenu(null)}
                                    >
                                      <i className="bi bi-person-lines-fill me-2 text-primary"></i>
                                      View Lead
                                    </Link>
                                  </li>
                                )}
                              </ul>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="badge bg-danger-subtle text-danger fw-bold px-2 py-1">
                            {item.deal_number || `REQ #${item.id}`}
                          </span>
                          <div className="text-muted small mt-1">
                            {item.created_at ? formatDateDDMMYYYY(item.created_at) : "-"}
                          </div>
                        </td>
                        <td>
                          {(() => {
                            const leadId = item.lead_id || item.deal?.lead_id;
                            return leadId ? (
                              <Link
                                href={`${basePath}/leads/${leadId}`}
                                className="fw-bold text-primary small text-decoration-none d-inline-flex align-items-center gap-1"
                                title="View Lead Details"
                              >
                                <span>{customerName}</span>
                                <i className="bi bi-box-arrow-up-right" style={{ fontSize: "11px" }}></i>
                              </Link>
                            ) : (
                              <div className="fw-bold text-dark small">{customerName}</div>
                            );
                          })()}
                          {item.customer_phone && (
                            <div className="text-muted" style={{ fontSize: "12px" }}>
                              {item.customer_phone}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="fw-semibold text-dark small">{vehicleName}</div>
                        </td>
                        <td>
                          <div className="small fw-semibold text-dark">
                            {item.requested_by_name || "Sales Executive"}
                          </div>
                          {item.manager_action_by_name ? (
                            <span className="badge bg-success-subtle text-success border border-success-subtle mt-1">
                              Manager Approved: {item.manager_action_by_name}
                            </span>
                          ) : (
                            <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle mt-1">
                              {item.approval_stage === "manager_pending" ? "Manager Pending" : "Admin Pending"}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="fw-bold text-danger small">
                            Total: ₹{totalDisc.toLocaleString("en-IN")}
                          </div>
                          <div className="text-muted" style={{ fontSize: "11px" }}>
                            Cash: ₹{cashDisc.toLocaleString("en-IN")}
                            {hasAcc ? ` • Acc: ${formatAccessoriesDisplay(accDiscRaw)}` : ""}
                            {otherDisc > 0 ? ` • Other: ₹${otherDisc.toLocaleString("en-IN")}` : ""}
                          </div>
                        </td>
                        <td className="text-end">
                          {item.proposed_price !== null && item.proposed_price !== undefined ? (
                            <span className="fw-bold text-success small">
                              ₹{Number(item.proposed_price).toLocaleString("en-IN")}
                            </span>
                          ) : (
                            <span className="text-muted small">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={pagination.current_page || currentPage}
            lastPage={pagination.last_page || 1}
            total={pagination.total || 0}
            perPage={pagination.per_page || perPage}
            onPageChange={(page) => setCurrentPage(page)}
            onPerPageChange={(newPerPage) => {
              setPerPage(newPerPage);
              setCurrentPage(1);
            }}
            itemName="discount requests"
          />
        </div>
      </div>
    </AdminLayout>
  );
}
