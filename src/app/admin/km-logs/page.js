"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import Pagination from "@/components/common/Pagination";
import api from "@/lib/axios";
import { userApi } from "@/services/userApi";
import { getAuthenticatedUser, normalizeRole } from "@/utils/auth";
import { extractApiErrorMessage } from "@/utils/followUpOptions";

const LEGACY_STORAGE_KEY = "csd_km_travel_logs";

export default function KmLogsPage() {
  const { showToast } = useToast();
  const [currentUser, setCurrentUser] = useState(null);
  const [logs, setLogs] = useState([]);
  const [salesExecutives, setSalesExecutives] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Add / Edit Modal State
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

  const roleNorm = normalizeRole(currentUser?.role);
  const isAdmin = roleNorm === "super_admin" || roleNorm === "admin";
  const isManager = roleNorm === "sales_manager" || roleNorm === "manager";
  const isExecutive =
    roleNorm === "sales_executive" || roleNorm === "executive" || roleNorm === "sales";
  const canFilterByUser = isAdmin || isManager;

  const fetchSalesExecutives = useCallback(async () => {
    try {
      const res = await userApi.getUsers({ per_page: 500 });
      const list = res?.data || res?.users || (Array.isArray(res) ? res : []);
      const execs = list.filter((u) => {
        const r = normalizeRole(u?.role);
        return r === "sales_executive" || r === "executive" || r === "sales";
      });
      setSalesExecutives(execs);
    } catch {
      setSalesExecutives([]);
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/km-logs", { params: { per_page: 500 } });
      const list = res.data?.data || res.data?.logs || (Array.isArray(res.data) ? res.data : []);
      setLogs(Array.isArray(list) ? list : []);
    } catch (err) {
      setLogs([]);
      showToast(extractApiErrorMessage(err, "Failed to load KM travel logs."), "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchLogs();
    if (canFilterByUser) {
      fetchSalesExecutives();
    }
  }, [fetchLogs, fetchSalesExecutives, canFilterByUser]);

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
        const updated = res.data?.data || { ...editingItem, ...payload };
        setLogs((prev) => prev.map((item) => (item.id === editingItem.id ? updated : item)));
        showToast(res.data?.message || "KM entry updated successfully!", "success");
        setShowModal(false);
        return;
      }

      const res = await api.post("/km-logs", payload);
      if (res.data?.status === false) {
        showToast(res.data?.message || "Failed to log KM entry.", "error");
        return;
      }
      const created = res.data?.data;
      if (created) {
        setLogs((prev) => [created, ...prev]);
      } else {
        await fetchLogs();
      }
      showToast(res.data?.message || "KM entry logged successfully!", "success");
      setShowModal(false);
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to save KM entry."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await api.delete(`/km-logs/${id}`);
      if (res.data?.status === false) {
        showToast(res.data?.message || "Failed to delete KM entry.", "error");
        return;
      }
      setLogs((prev) => prev.filter((item) => item.id !== id));
      showToast(res.data?.message || "KM entry deleted successfully!", "success");
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to delete KM entry."), "error");
    }
  };

  const filteredLogs = useMemo(() => {
    return logs.filter((item) => {
      if (isExecutive && currentUser?.id && String(item.user_id) !== String(currentUser.id)) {
        return false;
      }
      if (selectedUserId && String(item.user_id) !== String(selectedUserId)) {
        return false;
      }
      if (startDate && item.date < startDate) {
        return false;
      }
      if (endDate && item.date > endDate) {
        return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchRemark = (item.remark || "").toLowerCase().includes(q);
        const matchUser = (item.user_name || "").toLowerCase().includes(q);
        const matchDate = (item.date || "").toLowerCase().includes(q);
        const matchKm = String(item.km || "").includes(q);
        if (!matchRemark && !matchUser && !matchDate && !matchKm) return false;
      }
      return true;
    });
  }, [logs, isExecutive, currentUser, selectedUserId, startDate, endDate, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / itemsPerPage));
  const paginatedLogs = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredLogs.slice(start, start + itemsPerPage);
  }, [filteredLogs, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedUserId, startDate, endDate]);

  const totalKm = useMemo(
    () => filteredLogs.reduce((sum, item) => sum + Number(item.km || 0), 0),
    [filteredLogs]
  );

  const canEditOrDelete = isAdmin || isExecutive;

  const getExecutiveDisplayName = useCallback(
    (item) => {
      if (item?.user?.name) return item.user.name;
      if (item?.user_name) return item.user_name;
      const match = salesExecutives.find((u) => String(u.id) === String(item?.user_id));
      return match?.name || match?.full_name || match?.username || "Sales Executive";
    },
    [salesExecutives]
  );

  return (
    <AdminLayout>
      <div className="page-body">
        {/* Page Header */}
        <div className="page-header-wrapper">
          <div>
            <h1 className="page-title mt-1 d-flex align-items-center gap-2">
              <i className="bi bi-speedometer2 text-primary"></i>
              <span>KM Travel Logs</span>
            </h1>
            <p className="text-muted small mb-0">
              Track daily field travel distance and remarks for Sales Executives
            </p>
          </div>
          <div className="page-header-actions d-flex align-items-center gap-2">
            <span className="badge bg-primary-subtle text-primary fs-6 px-3 py-2">
              Total: {totalKm.toFixed(1)} KM
            </span>
            {isExecutive && (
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

        {/* Filters Card */}
        <div className="card border-0 shadow-sm mb-4" style={{ borderRadius: "12px" }}>
          <div className="card-body p-3">
            <div className="row g-3 align-items-end">
              <div className={canFilterByUser ? "col-md-4" : "col-md-6"}>
                <label className="form-label small fw-semibold text-muted mb-1">Search</label>
                <div className="input-group">
                  <span className="input-group-text bg-light border-end-0">
                    <i className="bi bi-search text-muted"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control border-start-0"
                    placeholder="Search by executive, remark, date, or KM..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
              </div>
              {canFilterByUser && (
                <div className="col-md-3">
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
              <div className={canFilterByUser ? "col-md-2" : "col-md-3"}>
                <label className="form-label small fw-semibold text-muted mb-1">From Date</label>
                <input
                  type="date"
                  className="form-control"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className={canFilterByUser ? "col-md-2" : "col-md-3"}>
                <label className="form-label small fw-semibold text-muted mb-1">To Date</label>
                <input
                  type="date"
                  className="form-control"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
              {canFilterByUser && (startDate || endDate || selectedUserId || searchTerm) && (
                <div className="col-md-1">
                  <button
                    type="button"
                    className="btn btn-outline-secondary w-100"
                    onClick={() => {
                      setSearchTerm("");
                      setSelectedUserId("");
                      setStartDate("");
                      setEndDate("");
                    }}
                    title="Reset Filters"
                  >
                    <i className="bi bi-arrow-counterclockwise"></i>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Table Card */}
        <div className="table-card card border-0 shadow-sm" style={{ borderRadius: "12px", overflow: "hidden" }}>
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light text-uppercase small">
                <tr>
                  <th style={{ width: "60px" }} className="text-center">#</th>
                  <th style={{ width: "130px" }}>Date</th>
                  <th>Sales Executive</th>
                  <th style={{ width: "140px" }} className="text-end">Distance (KM)</th>
                  <th>Remark</th>
                  {canEditOrDelete && (
                    <th style={{ width: "120px" }} className="text-center">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={canEditOrDelete ? 6 : 5} className="text-center py-5">
                      <div className="spinner-border spinner-border-sm text-primary me-2"></div>
                      Loading KM logs...
                    </td>
                  </tr>
                ) : paginatedLogs.length === 0 ? (
                  <tr>
                    <td colSpan={canEditOrDelete ? 6 : 5} className="text-center py-5 text-muted">
                      <i className="bi bi-speedometer2 fs-2 d-block mb-2 opacity-50"></i>
                      No KM travel logs found.
                    </td>
                  </tr>
                ) : (
                  paginatedLogs.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="text-center text-muted">
                        {(currentPage - 1) * itemsPerPage + idx + 1}
                      </td>
                      <td className="fw-semibold text-dark">{item.date}</td>
                      <td>
                        <span className="fw-medium text-dark">
                          {getExecutiveDisplayName(item)}
                        </span>
                      </td>
                      <td className="text-end fw-bold text-primary">
                        {Number(item.km || 0).toFixed(1)} km
                      </td>
                      <td className="text-muted">{item.remark}</td>
                      {canEditOrDelete && (
                        <td className="text-center">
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
                              type="button"
                              className="btn btn-sm btn-outline-danger"
                              onClick={() => handleDelete(item.id)}
                              title="Delete Entry"
                            >
                              <i className="bi bi-trash3"></i>
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="card-footer bg-white border-top py-3 px-4">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              totalItems={filteredLogs.length}
              itemsPerPage={itemsPerPage}
            />
          </div>
        </div>
      </div>

      {/* Add / Edit KM Entry Modal */}
      {showModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(19, 28, 39, 0.65)", zIndex: 1055 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: "14px" }}>
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold text-dark">
                  <i className="bi bi-speedometer2 me-2 text-primary"></i>
                  {editingItem ? "Edit KM Travel Entry" : "Log KM Travel Entry"}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowModal(false)}
                ></button>
              </div>
              <form onSubmit={handleSubmit}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label fw-bold small text-dark">
                      Date <span className="text-danger">*</span>
                    </label>
                    <input
                      type="date"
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
                    {isSubmitting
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
