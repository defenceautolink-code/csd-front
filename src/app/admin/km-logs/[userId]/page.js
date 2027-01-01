"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import Pagination from "@/components/common/Pagination";
import api from "@/lib/axios";
import { getAuthenticatedUser, normalizeRole } from "@/utils/auth";
import { extractApiErrorMessage } from "@/utils/followUpOptions";
import CustomLoader from "@/components/common/CustomLoader";
import useAsyncAction from "@/utils/useAsyncAction";
import DateInput from "@/components/common/DateInput";

const formatINR = (val) =>
  Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function ExecutiveKmLogsDetailPage() {
  const { run, isPending } = useAsyncAction();
  const { showToast } = useToast();
  const params = useParams();
  const pathname = usePathname();
  const userId = params?.userId;

  const [currentUser, setCurrentUser] = useState(null);
  const [executive, setExecutive] = useState(null);
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState({
    total_entries: 0,
    total_km: 0,
    total_amount: 0,
    unpaid_count: 0,
    unpaid_km: 0,
    unpaid_amount: 0,
    paid_amount: 0,
  });
  const [loading, setLoading] = useState(true);

  // Server-Side Filters & Pagination (default status = "unpaid")
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("unpaid");
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
  });

  // Payment Mode: "all_filtered" (all unpaid across pages matching current filter) or "selected" (checked rows on current page)
  const [payScope, setPayScope] = useState("all_filtered");
  const [selectedLogIds, setSelectedLogIds] = useState([]);
  const [paymentForm, setPaymentForm] = useState({
    payment_type: "Cash",
    payment_date: new Date().toISOString().split("T")[0],
    reference_no: "",
    remark: "",
  });
  const [isPaying, setIsPaying] = useState(false);

  // Admin Edit Unpaid Entry Modal State
  const [editingItem, setEditingItem] = useState(null);
  const [editForm, setEditForm] = useState({ date: "", km: "", remark: "" });
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    setCurrentUser(getAuthenticatedUser());
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const roleNorm = normalizeRole(currentUser?.role);
  const isAdmin = roleNorm === "super_admin" || roleNorm === "admin";
  const backPath = pathname?.startsWith("/sales-manager")
    ? "/sales-manager/km-logs"
    : "/admin/km-logs";

  const fetchExecutiveLogs = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const queryParams = {
        user_id: userId,
        page: currentPage,
        per_page: perPage,
      };
      if (debouncedSearch) queryParams.search = debouncedSearch;
      if (fromDate) queryParams.from_date = fromDate;
      if (toDate) queryParams.to_date = toDate;
      if (statusFilter !== "All") queryParams.payment_status = statusFilter;

      const res = await api.get("/km-logs", { params: queryParams });
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      setLogs(list);
      if (res.data?.executive) {
        setExecutive(res.data.executive);
      } else if (list[0]?.user_name) {
        setExecutive({ id: userId, name: list[0].user_name });
      }
      if (res.data?.summary) {
        setSummary(res.data.summary);
      }
      if (res.data?.pagination) {
        setPagination(res.data.pagination);
      }
      setSelectedLogIds([]);
    } catch (err) {
      setLogs([]);
      showToast(extractApiErrorMessage(err, "Failed to load executive KM logs."), "error");
    } finally {
      setLoading(false);
    }
  }, [userId, currentPage, perPage, debouncedSearch, fromDate, toDate, statusFilter, showToast]);

  useEffect(() => {
    fetchExecutiveLogs();
  }, [fetchExecutiveLogs]);

  useEffect(() => {
    setCurrentPage(1);
    setPayScope("all_filtered");
    setSelectedLogIds([]);
  }, [debouncedSearch, fromDate, toDate, statusFilter, perPage]);

  const pageUnpaidLogs = useMemo(
    () => logs.filter((l) => (l.payment_status || "unpaid").toLowerCase() !== "paid"),
    [logs]
  );

  const checkedPageUnpaidLogs = useMemo(
    () => pageUnpaidLogs.filter((l) => selectedLogIds.includes(l.id)),
    [pageUnpaidLogs, selectedLogIds]
  );

  const toggleSelectLog = (logId) => {
    setPayScope("selected");
    setSelectedLogIds((prev) =>
      prev.includes(logId) ? prev.filter((id) => id !== logId) : [...prev, logId]
    );
  };

  const toggleSelectPageUnpaid = () => {
    setPayScope("selected");
    if (selectedLogIds.length === pageUnpaidLogs.length) {
      setSelectedLogIds([]);
    } else {
      setSelectedLogIds(pageUnpaidLogs.map((l) => l.id));
    }
  };

  const payCount =
    payScope === "all_filtered" ? Number(summary.unpaid_count || 0) : checkedPageUnpaidLogs.length;
  const payKm =
    payScope === "all_filtered"
      ? Number(summary.unpaid_km || 0)
      : checkedPageUnpaidLogs.reduce((sum, l) => sum + Number(l.km || 0), 0);
  const payAmount =
    payScope === "all_filtered"
      ? Number(summary.unpaid_amount || 0)
      : checkedPageUnpaidLogs.reduce((sum, l) => sum + Number(l.amount || 0), 0);

  const handleCompletePayment = async (e) => {
    e.preventDefault();
    if (payCount === 0) {
      showToast("No unpaid KM entries selected for payment.", "warning");
      return;
    }

    setIsPaying(true);
    try {
      const payload = {
        user_id: Number(userId),
        payment_type: paymentForm.payment_type,
        payment_date: paymentForm.payment_date,
        reference_no:
          paymentForm.payment_type === "Cash"
            ? null
            : paymentForm.reference_no.trim() || null,
        remark: paymentForm.remark.trim() || null,
      };

      if (payScope === "selected") {
        payload.log_ids = checkedPageUnpaidLogs.map((l) => l.id);
      } else {
        if (fromDate) payload.from_date = fromDate;
        if (toDate) payload.to_date = toDate;
        if (debouncedSearch) payload.search = debouncedSearch;
      }

      const res = await api.post("/km-logs/pay", payload);
      if (res.data?.status === false) {
        showToast(res.data?.message || "Failed to process payment.", "error");
        return;
      }
      showToast(res.data?.message || "KM travel payment completed successfully!", "success");
      setPaymentForm((prev) => ({ ...prev, reference_no: "", remark: "" }));
      setPayScope("all_filtered");
      await fetchExecutiveLogs();
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to process payment."), "error");
    } finally {
      setIsPaying(false);
    }
  };

  const handleOpenEdit = (item) => {
    if (item.payment_status === "paid") {
      showToast("Paid KM entry cannot be edited.", "warning");
      return;
    }
    setEditingItem(item);
    setEditForm({
      date: item.date || "",
      km: item.km ?? "",
      remark: item.remark || "",
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingItem) return;
    setIsUpdating(true);
    try {
      const res = await api.put(`/km-logs/${editingItem.id}`, {
        date: editForm.date,
        km: Number(editForm.km),
        remark: editForm.remark.trim(),
      });
      if (res.data?.status === false) {
        showToast(res.data?.message || "Failed to update KM entry.", "error");
        return;
      }
      showToast(res.data?.message || "KM entry updated successfully!", "success");
      setEditingItem(null);
      await fetchExecutiveLogs();
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to update KM entry."), "error");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async (item) => {
    if (item.payment_status === "paid") {
      showToast("Paid KM entry cannot be deleted.", "warning");
      return;
    }
    try {
      const res = await api.delete(`/km-logs/${item.id}`);
      if (res.data?.status === false) {
        showToast(res.data?.message || "Failed to delete KM entry.", "error");
        return;
      }
      showToast(res.data?.message || "KM entry deleted successfully!", "success");
      await fetchExecutiveLogs();
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to delete KM entry."), "error");
    }
  };

  const execDisplayName = executive?.name || `Sales Executive #${userId}`;

  return (
    <AdminLayout>
      <div className="page-body">
        {/* Header */}
        <div className="page-header-wrapper">
          <div>
            <Link
              href={backPath}
              className="btn btn-sm btn-outline-secondary mb-2 d-inline-flex align-items-center gap-1"
            >
              <i className="bi bi-arrow-left"></i>
              <span>Back to Petrol Allowance</span>
            </Link>
            <h1 className="page-title mt-1 d-flex align-items-center gap-2">
              <i className="bi bi-person-badge text-primary"></i>
              <span>Petrol Allowance — {execDisplayName}</span>
            </h1>
            <p className="text-muted small mb-0">
              Filter by date range or status, review travel entries, and process payments
            </p>
          </div>
          <div className="page-header-actions d-flex flex-wrap align-items-center gap-2">
            <span className="badge bg-primary-subtle text-primary fs-6 px-3 py-2">
              Total KM: {Number(summary.total_km || 0).toFixed(1)} km
            </span>
            <span className="badge bg-success-subtle text-success border border-success-subtle fs-6 px-3 py-2">
              Paid: ₹{formatINR(summary.paid_amount)}
            </span>
            <span className="badge bg-warning-subtle text-dark border border-warning-subtle fs-6 px-3 py-2">
              Unpaid: ₹{formatINR(summary.unpaid_amount)} ({summary.unpaid_count} entries)
            </span>
          </div>
        </div>

        {/* Filters Card */}
        <div className="card border-0 shadow-sm mb-3 ui-box-6">
          <div className="card-body p-3">
            <div className="row g-2 align-items-end">
              <div className="col-md-4">
                <label className="form-label small fw-semibold text-muted mb-1">Search</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Search remark, date, KM, ref..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small fw-semibold text-muted mb-1">From Date</label>
                <DateInput
                  
                  className="form-control"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small fw-semibold text-muted mb-1">To Date</label>
                <DateInput
                  
                  className="form-control"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
              <div className="col-md-2">
                <label className="form-label small fw-semibold text-muted mb-1">Status</label>
                <select
                  className="form-select"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="unpaid">Unpaid Only</option>
                  <option value="paid">Paid Only</option>
                  <option value="All">All (Paid & Unpaid)</option>
                </select>
              </div>
              <div className="col-md-2">
                <button
                  type="button"
                  className="btn btn-outline-secondary w-100"
                  onClick={() => {
                    setSearchTerm("");
                    setFromDate("");
                    setToDate("");
                    setStatusFilter("unpaid");
                  }}
                >
                  Reset Filters
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Admin Payment Box */}
        {isAdmin && Number(summary.unpaid_count || 0) > 0 && (
          <div className="card border-0 shadow-sm mb-3 ui-box-6">
            <div className="card-body p-3">
              <form onSubmit={handleCompletePayment}>
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 border-bottom pb-2">
                  <div className="d-flex flex-wrap align-items-center gap-2">
                    <h6 className="fw-bold text-dark mb-0 me-2">
                      <i className="bi bi-wallet2 text-success me-2"></i>
                      Process Payment
                    </h6>
                    <div className="btn-group btn-group-sm" role="group">
                      <button
                        type="button"
                        className={`btn ${
                          payScope === "all_filtered" ? "btn-primary" : "btn-outline-primary"
                        }`}
                        onClick={() => {
                          setPayScope("all_filtered");
                          setSelectedLogIds([]);
                        }}
                      >
                        All Filtered Unpaid ({summary.unpaid_count})
                      </button>
                      <button
                        type="button"
                        className={`btn ${
                          payScope === "selected" ? "btn-primary" : "btn-outline-primary"
                        }`}
                        onClick={() => {
                          setPayScope("selected");
                          if (selectedLogIds.length === 0) {
                            setSelectedLogIds(pageUnpaidLogs.map((l) => l.id));
                          }
                        }}
                      >
                        Checked on Page ({checkedPageUnpaidLogs.length})
                      </button>
                    </div>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span className="badge bg-primary-subtle text-primary px-2 py-1">
                      {payCount} entries • {payKm.toFixed(1)} KM
                    </span>
                    <span className="badge bg-success text-white px-3 py-1 fs-6">
                      Payable: ₹{formatINR(payAmount)}
                    </span>
                  </div>
                </div>

                <div className="row g-2 align-items-end">
                  <div className="col-md-3">
                    <label className="form-label small fw-bold text-dark mb-1">
                      Payment Type <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={paymentForm.payment_type}
                      onChange={(e) => {
                        const nextType = e.target.value;
                        setPaymentForm({
                          ...paymentForm,
                          payment_type: nextType,
                          reference_no: nextType === "Cash" ? "" : paymentForm.reference_no,
                        });
                      }}
                      required
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI / GPay">UPI / GPay</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                  <div className="col-md-2">
                    <label className="form-label small fw-bold text-dark mb-1">
                      Payment Date <span className="text-danger">*</span>
                    </label>
                    <DateInput
                      
                      className="form-control form-control-sm"
                      value={paymentForm.payment_date}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, payment_date: e.target.value })
                      }
                      required
                    />
                  </div>
                  {paymentForm.payment_type !== "Cash" && (
                    <div className="col-md-2">
                      <label className="form-label small fw-bold text-dark mb-1">
                        Reference No
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="UTR / Ref (Optional)"
                        value={paymentForm.reference_no}
                        onChange={(e) =>
                          setPaymentForm({ ...paymentForm, reference_no: e.target.value })
                        }
                      />
                    </div>
                  )}
                  <div className={paymentForm.payment_type === "Cash" ? "col-md-5" : "col-md-3"}>
                    <label className="form-label small fw-bold text-dark mb-1">Remark</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Payment note (Optional)"
                      value={paymentForm.remark}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, remark: e.target.value })
                      }
                    />
                  </div>
                  <div className="col-md-2">
                    <button
                      type="submit"
                      className="btn btn-sm btn-success w-100 fw-semibold"
                      disabled={isPaying || payCount === 0}
                    >
                      {isPaying && <CustomLoader variant="inline" className="me-1" />}{isPaying ? "Processing..." : "Mark as Paid"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Server-Paginated Records Table */}
        <div className="table-card card border-0 shadow-sm ui-box-7">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light small text-uppercase">
                <tr>
                  {isAdmin && (
                    <th className="text-center ui-head-cell-w-45">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={
                          pageUnpaidLogs.length > 0 &&
                          selectedLogIds.length === pageUnpaidLogs.length
                        }
                        disabled={pageUnpaidLogs.length === 0}
                        onChange={toggleSelectPageUnpaid}
                        title="Select All on Page"
                      />
                    </th>
                  )}
                  <th className="text-center ui-head-cell-w-55">#</th>
                  <th className="ui-head-cell-w-120">Date</th>
                  <th className="text-end ui-head-cell-w-110">KM</th>
                  <th className="text-end ui-head-cell-w-110">Rate (₹)</th>
                  <th className="text-end ui-head-cell-w-120">Amount (₹)</th>
                  <th>Remark</th>
                  <th className="text-center ui-head-cell-w-180">Status / Payment</th>
                  {isAdmin && <th className="text-center ui-head-cell-w-100">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={isAdmin ? 9 : 7} className="text-center py-5">
                      <CustomLoader variant="inline" className="text-primary me-2" />
                      Loading KM travel records...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 9 : 7} className="text-center py-5 text-muted">
                      <i className="bi bi-speedometer2 fs-2 d-block mb-2 opacity-50"></i>
                      No KM entries match the selected filters.
                    </td>
                  </tr>
                ) : (
                  logs.map((item, idx) => {
                    const isPaid = (item.payment_status || "unpaid").toLowerCase() === "paid";
                    return (
                      <tr key={item.id}>
                        {isAdmin && (
                          <td className="text-center">
                            {!isPaid && (
                              <input
                                type="checkbox"
                                className="form-check-input"
                                checked={selectedLogIds.includes(item.id)}
                                onChange={() => toggleSelectLog(item.id)}
                              />
                            )}
                          </td>
                        )}
                        <td className="text-center text-muted">
                          {(pagination.current_page - 1) * pagination.per_page + idx + 1}
                        </td>
                        <td className="fw-semibold text-dark">{item.date}</td>
                        <td className="text-end fw-bold text-primary">
                          {Number(item.km || 0).toFixed(1)} km
                        </td>
                        <td className="text-end text-muted">₹{formatINR(item.rate_per_km)}</td>
                        <td className="text-end fw-bold text-dark">₹{formatINR(item.amount)}</td>
                        <td className="text-muted">{item.remark}</td>
                        <td className="text-center">
                          {isPaid ? (
                            <div>
                              <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">
                                <i className="bi bi-check-circle-fill me-1"></i>Paid
                              </span>
                              {item.payment && (
                                <div className="text-muted mt-1 ui-text-fs-11">
                                  {item.payment.payment_type}
                                  {item.payment.payment_date
                                    ? ` • ${item.payment.payment_date}`
                                    : ""}
                                  {item.payment.reference_no
                                    ? ` (${item.payment.reference_no})`
                                    : ""}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="badge bg-warning-subtle text-dark border border-warning-subtle px-2 py-1">
                              Unpaid
                            </span>
                          )}
                        </td>
                        {isAdmin && (
                          <td className="text-center">
                            {isPaid ? (
                              <span className="text-muted small">Locked</span>
                            ) : (
                              <div className="d-inline-flex gap-1">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-primary"
                                  onClick={() => handleOpenEdit(item)}
                                  title="Edit Entry"
                                >
                                  <i className="bi bi-pencil-square"></i>
                                </button>
                                <button
                                  disabled={isPending(`delete-${item.id}`)}
                                  type="button"
                                  className="btn btn-sm btn-outline-danger"
                                  onClick={() => run(`delete-${item.id}`, () => handleDelete(item))}
                                  title="Delete Entry"
                                >
                                  {isPending(`delete-${item.id}`) ? <CustomLoader variant="inline" /> : <i className="bi bi-trash3"></i>}
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="card-footer bg-white border-top py-2 px-4">
            <Pagination
              currentPage={pagination.current_page}
              lastPage={pagination.last_page}
              total={pagination.total}
              perPage={pagination.per_page}
              onPageChange={setCurrentPage}
              onPerPageChange={(n) => {
                setPerPage(n);
                setCurrentPage(1);
              }}
              perPageOptions={[10, 25, 50, 100]}
              itemName="entries"
            />
          </div>
        </div>
      </div>

      {/* Edit Unpaid KM Entry Modal (Admin) */}
      {editingItem && (
        <div
          className="modal fade show d-block ui-box-bg-10"
          tabIndex="-1"
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg ui-box-8">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold text-white mb-0">
                  <i className="bi bi-speedometer2 me-2 text-warning"></i>
                  Edit KM Travel Entry
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setEditingItem(null)}
                ></button>
              </div>
              <form onSubmit={handleEditSubmit}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label fw-bold small text-dark">
                      Date <span className="text-danger">*</span>
                    </label>
                    <DateInput
                      
                      className="form-control"
                      required
                      value={editForm.date}
                      onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-bold small text-dark">
                      Distance (KM) <span className="text-danger">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      className="form-control"
                      required
                      value={editForm.km}
                      onChange={(e) => setEditForm({ ...editForm, km: e.target.value })}
                    />
                  </div>
                  <div className="mb-0">
                    <label className="form-label fw-bold small text-dark">
                      Remark <span className="text-danger">*</span>
                    </label>
                    <textarea
                      className="form-control"
                      rows={3}
                      required
                      value={editForm.remark}
                      onChange={(e) => setEditForm({ ...editForm, remark: e.target.value })}
                    ></textarea>
                  </div>
                </div>
                <div className="modal-footer border-top px-4 py-3 bg-light">
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setEditingItem(null)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={isUpdating}>
                    {isUpdating && <CustomLoader variant="inline" className="me-1" />}{isUpdating ? "Saving..." : "Update KM Entry"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
