"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import Pagination from "@/components/common/Pagination";
import api from "@/lib/axios";
import { userApi } from "@/services/userApi";
import { getAuthenticatedUser, normalizeRole } from "@/utils/auth";
import { extractApiErrorMessage } from "@/utils/followUpOptions";
import CustomLoader from "@/components/common/CustomLoader";
import useAsyncAction from "@/utils/useAsyncAction";
import DateInput from "@/components/common/DateInput";

const LEGACY_STORAGE_KEY = "csd_km_travel_logs";

const formatINR = (val) =>
  Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function KmLogsPage() {
  const { run, isPending } = useAsyncAction();
  const { showToast } = useToast();
  const pathname = usePathname();
  const [currentUser, setCurrentUser] = useState(null);
  const [rows, setRows] = useState([]);
  const [salesExecutives, setSalesExecutives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [totalKm, setTotalKm] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);

  // Per-KM Rate State
  const [perKmRate, setPerKmRate] = useState(0);
  const [rateInput, setRateInput] = useState("");
  const [isSavingRate, setIsSavingRate] = useState(false);

  // Server-Side Filters & Pagination
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
  });

  // Add / Edit KM Entry Modal State (Sales Executive Add/Edit)
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    km: "",
    remark: "",
  });

  useEffect(() => {
    setCurrentUser(getAuthenticatedUser());
    if (typeof window !== "undefined") {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const roleNorm = normalizeRole(currentUser?.role);
  const isAdmin = roleNorm === "super_admin" || roleNorm === "admin";
  const isManager = roleNorm === "sales_manager" || roleNorm === "manager";
  const isExecutive =
    roleNorm === "sales_executive" || roleNorm === "executive" || roleNorm === "sales";
  const canFilterByUser = isAdmin || isManager;

  const kmBasePath = pathname?.startsWith("/sales-manager")
    ? "/sales-manager/km-logs"
    : "/admin/km-logs";

  const fetchSalesExecutives = useCallback(async () => {
    try {
      const res = await userApi.getUsers({ per_page: 500 });
      const list = res?.data || res?.users || (Array.isArray(res) ? res : []);
      const execs = list.filter((u) => {
        const r = normalizeRole(u?.role);
        return r === "sales_executive" || r === "executive" || r === "sales" || r === "sales_manager" || r === "manager";
      });
      setSalesExecutives(execs);
    } catch {
      setSalesExecutives([]);
    }
  }, []);

  const fetchData = useCallback(async () => {
    if (!currentUser?.role) return;
    setLoading(true);
    try {
      const params = {
        page: currentPage,
        per_page: itemsPerPage,
      };
      if (debouncedSearch) params.search = debouncedSearch;

      if (isExecutive) {
        if (startDate) params.from_date = startDate;
        if (endDate) params.to_date = endDate;
        if (statusFilter !== "All") params.payment_status = statusFilter;
        const res = await api.get("/km-logs", { params });
        const list = res.data?.data || [];
        setRows(Array.isArray(list) ? list : []);
        setTotalKm(Number(res.data?.summary?.total_km ?? res.data?.total_km ?? 0));
        setTotalAmount(Number(res.data?.summary?.total_amount ?? 0));
        if (res.data?.pagination) {
          setPagination(res.data.pagination);
        }
        if (res.data?.per_km_rate !== undefined && res.data?.per_km_rate !== null) {
          const r = Number(res.data.per_km_rate) || 0;
          setPerKmRate(r);
          setRateInput(String(r));
        }
      } else {
        if (selectedUserId) params.user_id = selectedUserId;
        if (statusFilter !== "All") params.status = statusFilter;
        const res = await api.get("/km-logs/summary", { params });
        const list = res.data?.data || [];
        setRows(Array.isArray(list) ? list : []);
        setTotalKm(Number(res.data?.total_km ?? 0));
        if (res.data?.pagination) {
          setPagination(res.data.pagination);
        }
        if (res.data?.per_km_rate !== undefined && res.data?.per_km_rate !== null) {
          const r = Number(res.data.per_km_rate) || 0;
          setPerKmRate(r);
          setRateInput(String(r));
        }
      }
    } catch (err) {
      setRows([]);
      showToast(extractApiErrorMessage(err, "Failed to load KM travel logs."), "error");
    } finally {
      setLoading(false);
    }
  }, [
    currentUser?.role,
    isExecutive,
    currentPage,
    itemsPerPage,
    debouncedSearch,
    selectedUserId,
    statusFilter,
    startDate,
    endDate,
    showToast,
  ]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (canFilterByUser) {
      fetchSalesExecutives();
    }
  }, [canFilterByUser, fetchSalesExecutives]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, selectedUserId, statusFilter, startDate, endDate, itemsPerPage]);

  const handleSaveRate = async (e) => {
    e.preventDefault();
    const numericRate = Number(rateInput);
    if (rateInput === "" || Number.isNaN(numericRate) || numericRate < 0) {
      showToast("Please enter a valid per-KM rate (0 or greater).", "error");
      return;
    }

    setIsSavingRate(true);
    try {
      const res = await api.put("/km-logs/rate", { per_km_rate: numericRate });
      if (res.data?.status === false) {
        showToast(res.data?.message || "Failed to update per-KM rate.", "error");
        return;
      }
      const savedRate = Number(res.data?.data?.per_km_rate ?? numericRate);
      setPerKmRate(savedRate);
      setRateInput(String(savedRate));
      showToast(res.data?.message || "Per-KM rate updated successfully!", "success");
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to update per-KM rate."), "error");
    } finally {
      setIsSavingRate(false);
    }
  };

  const handleOpenAdd = () => {
    setEditingItem(null);
    setFormData({
      date: new Date().toISOString().split("T")[0],
      km: "",
      remark: "",
    });
    setShowModal(true);
  };

  const handleOpenEdit = (item) => {
    if (item.payment_status === "paid") {
      showToast("Paid KM entry cannot be edited.", "warning");
      return;
    }
    setEditingItem(item);
    setFormData({
      date: item.date || new Date().toISOString().split("T")[0],
      km: item.km ?? "",
      remark: item.remark || "",
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.km || Number(formData.km) <= 0) {
      showToast("Please enter valid kilometers (greater than 0).", "error");
      return;
    }
    if (!formData.remark.trim()) {
      showToast("Please enter a remark.", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        date: formData.date,
        km: Number(formData.km),
        remark: formData.remark.trim(),
      };

      if (editingItem) {
        const res = await api.put(`/km-logs/${editingItem.id}`, payload);
        if (res.data?.status === false) {
          showToast(res.data?.message || "Failed to update KM entry.", "error");
          return;
        }
        showToast(res.data?.message || "KM entry updated successfully!", "success");
        setShowModal(false);
        await fetchData();
        return;
      }

      const res = await api.post("/km-logs", payload);
      if (res.data?.status === false) {
        showToast(res.data?.message || "Failed to log KM entry.", "error");
        return;
      }
      showToast(res.data?.message || "KM entry logged successfully!", "success");
      setShowModal(false);
      await fetchData();
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to save KM entry."), "error");
    } finally {
      setIsSubmitting(false);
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
      await fetchData();
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to delete KM entry."), "error");
    }
  };

  // Live calculation for Add / Edit modal
  const activeModalRate = editingItem
    ? Number(editingItem.rate_per_km ?? perKmRate)
    : perKmRate;
  const activeModalKm = Number(formData.km) > 0 ? Number(formData.km) : 0;
  const activeModalAmount = Math.round(activeModalKm * activeModalRate * 100) / 100;

  return (
    <AdminLayout>
      <div className="page-body">
        {/* Page Header */}
        <div className="page-header-wrapper">
          <div>
            <h1 className="page-title mt-1 d-flex align-items-center gap-2">
              <i className="bi bi-speedometer2 text-primary"></i>
              <span>Petrol Allowance</span>
            </h1>
            <p className="text-muted small mb-0">
              Track daily field travel distance, per-KM rate, and reimbursement payments
            </p>
          </div>
          <div className="page-header-actions d-flex flex-wrap align-items-center gap-2">
            {!isExecutive && (
              <>
                <span className="badge bg-info-subtle text-dark border border-info-subtle fs-6 px-3 py-2">
                  Rate: ₹{formatINR(perKmRate)} / km
                </span>
                <span className="badge bg-primary-subtle text-primary fs-6 px-3 py-2">
                  Total: {totalKm.toFixed(1)} KM
                </span>
              </>
            )}
            {(isExecutive || isManager) && (
              <button
                type="button"
                className="btn btn-primary d-flex align-items-center gap-2 shadow-sm"
                onClick={handleOpenAdd}
              >
                <i className="bi bi-plus-lg"></i>
                <span>Log KM Entry</span>
              </button>
            )}
          </div>
        </div>

        {/* Admin Per-KM Rate Configuration Card */}
        {isAdmin && (
          <div className="card border-0 shadow-sm mb-3 ui-box-6">
            <div className="card-body py-3 px-3">
              <form onSubmit={handleSaveRate} className="row g-2 align-items-end">
                <div className="col-md-5 col-lg-6">
                  <div className="d-flex align-items-center gap-2">
                    <div
                      className="rounded-circle bg-primary-subtle text-primary d-flex align-items-center justify-content-center flex-shrink-0 ui-box-size-36"
                    >
                      <i className="bi bi-currency-rupee fs-5"></i>
                    </div>
                    <div>
                      <div className="fw-bold text-dark small">Per-KM Travel Rate (₹ / KM)</div>
                      <div className="text-muted ui-note-fs-12">
                        Applies automatically to new KM entries. Older saved records retain their original locked rate.
                      </div>
                    </div>
                  </div>
                </div>
                <div className="col-md-4 col-lg-3">
                  <label className="form-label small fw-semibold text-muted mb-1">
                    Rate per KM (₹)
                  </label>
                  <div className="input-group input-group-sm">
                    <span className="input-group-text bg-light fw-bold">₹</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="form-control fw-bold"
                      placeholder="e.g. 5"
                      value={rateInput}
                      onChange={(e) => setRateInput(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="col-md-3 col-lg-3">
                  <button
                    type="submit"
                    className="btn btn-sm btn-primary w-100 fw-semibold"
                    disabled={isSavingRate}
                  >
                    {isSavingRate && <CustomLoader variant="inline" className="me-1" />}{isSavingRate ? "Updating..." : "Save Per-KM Price"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Filters Card */}
        <div className="card border-0 shadow-sm mb-4 ui-box-6">
          <div className="card-body p-3">
            <div className="row g-2 align-items-end">
              <div className={canFilterByUser ? "col-md-5" : "col-lg-3 col-md-4"}>
                <label className="form-label small fw-semibold text-muted mb-1">Search</label>
                <div className="input-group">
                  <span className="input-group-text bg-light border-end-0">
                    <i className="bi bi-search text-muted"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control border-start-0"
                    placeholder="Search executive, remark, date..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
              </div>
              {canFilterByUser && (
                <div className="col-md-4">
                  <label className="form-label small fw-semibold text-muted mb-1">
                    Sales Executive
                  </label>
                  <select
                    className="form-select"
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                  >
                    <option value="">All Sales Executives</option>
                    {salesExecutives.map((exec) => (
                      <option key={exec.id} value={exec.id}>
                        {exec.name || exec.full_name || exec.username}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className={canFilterByUser ? "col-md-3" : "col-lg-2 col-md-2"}>
                <label className="form-label small fw-semibold text-muted mb-1">Status</label>
                <div className="d-flex gap-1">
                  <select
                    className="form-select"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="All">All Status</option>
                    <option value="unpaid">Unpaid</option>
                    <option value="paid">Paid</option>
                    {!isExecutive && <option value="partial">Partial</option>}
                  </select>
                  {canFilterByUser && (selectedUserId || searchTerm || statusFilter !== "All") && (
                    <button
                      type="button"
                      className="btn btn-outline-secondary px-2"
                      onClick={() => {
                        setSearchTerm("");
                        setSelectedUserId("");
                        setStatusFilter("All");
                      }}
                      title="Reset Filters"
                    >
                      <i className="bi bi-arrow-counterclockwise"></i>
                    </button>
                  )}
                </div>
              </div>
              {isExecutive && (
                <>
                  <div className="col-lg-2 col-md-3">
                    <label className="form-label small fw-semibold text-muted mb-1">From Date</label>
                    <DateInput
                      
                      className="form-control"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </div>
                  <div className="col-lg-2 col-md-3">
                    <label className="form-label small fw-semibold text-muted mb-1">To Date</label>
                    <div className="d-flex gap-1">
                      <DateInput
                        
                        className="form-control"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                      />
                      {(startDate || endDate || searchTerm || statusFilter !== "All") && (
                        <button
                          type="button"
                          className="btn btn-outline-secondary px-2"
                          onClick={() => {
                            setSearchTerm("");
                            setStatusFilter("All");
                            setStartDate("");
                            setEndDate("");
                          }}
                          title="Reset Filters"
                        >
                          <i className="bi bi-arrow-counterclockwise"></i>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="col-lg-3 col-md-12">
                    <div className="d-flex flex-wrap align-items-center justify-content-lg-end gap-2 pt-1">
                      <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-2">
                        Total: {totalKm.toFixed(1)} KM
                      </span>
                      <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-2">
                        Total ₹: ₹{formatINR(totalAmount)}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Table Card */}
        <div className="table-card card border-0 shadow-sm ui-box-7">
          <div className="table-responsive">
            {isExecutive ? (
              <table className="table table-hover align-middle mb-0">
                <thead className="table-light text-uppercase small">
                  <tr>
                    <th className="text-center ui-head-cell-w-55">#</th>
                    <th className="ui-head-cell-w-120">Date</th>
                    <th className="text-end ui-head-cell-w-125">Distance (KM)</th>
                    <th className="text-end ui-head-cell-w-120">Rate (₹/KM)</th>
                    <th className="text-end ui-head-cell-w-130">Amount (₹)</th>
                    <th>Remark</th>
                    <th className="text-center ui-select-w-150">Status</th>
                    <th className="text-center ui-head-cell-w-110">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="text-center py-5">
                        <CustomLoader variant="inline" className="text-primary me-2" />
                        Loading KM logs...
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-5 text-muted">
                        <i className="bi bi-speedometer2 fs-2 d-block mb-2 opacity-50"></i>
                        No KM travel logs found.
                      </td>
                    </tr>
                  ) : (
                    rows.map((item, idx) => {
                      const isPaid = (item.payment_status || "unpaid").toLowerCase() === "paid";
                      return (
                        <tr key={item.id}>
                          <td className="text-center text-muted">
                            {(pagination.current_page - 1) * pagination.per_page + idx + 1}
                          </td>
                          <td className="fw-semibold text-dark">{item.date}</td>
                          <td className="text-end fw-bold text-primary">
                            {Number(item.km || 0).toFixed(1)} km
                          </td>
                          <td className="text-end text-muted">
                            ₹{formatINR(item.rate_per_km)}
                          </td>
                          <td className="text-end fw-bold text-dark">
                            ₹{formatINR(item.amount)}
                          </td>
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
                                    {item.payment.payment_date ? ` • ${item.payment.payment_date}` : ""}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="badge bg-warning-subtle text-dark border border-warning-subtle px-2 py-1">
                                <i className="bi bi-clock-history me-1"></i>Unpaid
                              </span>
                            )}
                          </td>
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
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            ) : (
              <table className="table table-hover align-middle mb-0">
                <thead className="table-light text-uppercase small">
                  <tr>
                    <th className="text-center ui-head-cell-w-55">#</th>
                    <th>Sales Executive</th>
                    <th className="text-center ui-head-cell-w-110">Entries</th>
                    <th className="text-end ui-head-cell-w-130">Total KM</th>
                    <th className="text-end ui-head-cell-w-140">Paid (₹)</th>
                    <th className="text-end ui-head-cell-w-160">Unpaid Payable (₹)</th>
                    <th className="text-center ui-head-cell-w-120">Status</th>
                    <th className="text-center ui-head-cell-w-140">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="text-center py-5">
                        <CustomLoader variant="inline" className="text-primary me-2" />
                        Loading KM travel summary...
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-5 text-muted">
                        <i className="bi bi-speedometer2 fs-2 d-block mb-2 opacity-50"></i>
                        No KM travel logs found.
                      </td>
                    </tr>
                  ) : (
                    rows.map((exec, idx) => (
                      <tr key={exec.user_id || exec.user_name}>
                        <td className="text-center text-muted">
                          {(pagination.current_page - 1) * pagination.per_page + idx + 1}
                        </td>
                        <td>
                          <div className="fw-bold text-dark">{exec.user_name}</div>
                          {exec.latest_date && (
                            <div className="text-muted ui-text-fs-11">
                              Latest entry: {exec.latest_date}
                            </div>
                          )}
                        </td>
                        <td className="text-center">
                          <span className="badge bg-light text-dark border">
                            {exec.total_entries}
                          </span>
                        </td>
                        <td className="text-end fw-bold text-primary">
                          {Number(exec.total_km || 0).toFixed(1)} km
                        </td>
                        <td className="text-end fw-semibold text-success">
                          ₹{formatINR(exec.paid_amount)}
                        </td>
                        <td className="text-end fw-bold text-danger">
                          <div>₹{formatINR(exec.unpaid_amount)}</div>
                          {Number(exec.unpaid_km || 0) > 0 && (
                            <div className="text-muted fw-normal ui-text-fs-11">
                              ({Number(exec.unpaid_km).toFixed(1)} km unpaid)
                            </div>
                          )}
                        </td>
                        <td className="text-center">
                          {exec.overall_status === "Paid" ? (
                            <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">
                              Paid
                            </span>
                          ) : exec.overall_status === "Partial" ? (
                            <span className="badge bg-info-subtle text-dark border border-info-subtle px-2 py-1">
                              Partial
                            </span>
                          ) : (
                            <span className="badge bg-warning-subtle text-dark border border-warning-subtle px-2 py-1">
                              Unpaid
                            </span>
                          )}
                        </td>
                        <td className="text-center">
                          <Link
                            href={`${kmBasePath}/${exec.user_id}`}
                            className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1"
                          >
                            <i className="bi bi-eye"></i>
                            <span>{isAdmin ? "View & Pay" : "View"}</span>
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>

          <div className="card-footer bg-white border-top py-2 px-4">
            <Pagination
              currentPage={pagination.current_page}
              lastPage={pagination.last_page}
              total={pagination.total}
              perPage={pagination.per_page}
              onPageChange={setCurrentPage}
              onPerPageChange={(n) => {
                setItemsPerPage(n);
                setCurrentPage(1);
              }}
              perPageOptions={[10, 25, 50]}
              itemName={isExecutive ? "KM logs" : "executives"}
            />
          </div>
        </div>
      </div>

      {/* Add / Edit KM Entry Modal (Sales Executive) */}
      {showModal && (
        <div
          className="modal fade show d-block ui-box-bg-10"
          tabIndex="-1"
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg ui-box-8">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold text-white mb-0">
                  <i className="bi bi-speedometer2 me-2 text-warning"></i>
                  {editingItem ? "Edit KM Travel Entry" : "Log KM Travel Entry"}
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowModal(false)}
                ></button>
              </div>
              <form onSubmit={handleSubmit}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label fw-bold small text-dark">
                      Date <span className="text-danger">*</span>
                    </label>
                    <DateInput
                      
                      className="form-control"
                      required
                      value={formData.date}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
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
                      placeholder="e.g. 24.5"
                      required
                      value={formData.km}
                      onChange={(e) => setFormData({ ...formData, km: e.target.value })}
                    />
                  </div>

                  {/* Live KM * Rate Multiplication Preview */}
                  <div className="mb-3 p-3 rounded border bg-light d-flex align-items-center justify-content-between">
                    <div>
                      <div className="small text-muted">Per-KM Calculation</div>
                      <div className="fw-semibold text-dark small">
                        {activeModalKm.toFixed(1)} km × ₹{formatINR(activeModalRate)} / km
                      </div>
                    </div>
                    <div className="text-end">
                      <div className="small text-muted">Total Payable</div>
                      <div className="fw-bold fs-5 text-success">
                        ₹{formatINR(activeModalAmount)}
                      </div>
                    </div>
                  </div>

                  <div className="mb-0">
                    <label className="form-label fw-bold small text-dark">
                      Remark <span className="text-danger">*</span>
                    </label>
                    <textarea
                      className="form-control"
                      rows={3}
                      placeholder="e.g. Client visit at Gandhinagar..."
                      required
                      value={formData.remark}
                      onChange={(e) => setFormData({ ...formData, remark: e.target.value })}
                    ></textarea>
                  </div>
                </div>
                <div className="modal-footer border-top px-4 py-3 bg-light">
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setShowModal(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                    {isSubmitting && <CustomLoader variant="inline" className="me-1" />}{isSubmitting
                      ? "Saving..."
                      : editingItem
                      ? "Update KM Entry"
                      : "Save KM Entry"}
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
