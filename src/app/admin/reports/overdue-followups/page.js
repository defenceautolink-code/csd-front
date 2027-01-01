"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import axios from "axios";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import CustomLoader from "@/components/common/CustomLoader";
import Pagination from "@/components/common/Pagination";
import { formatDateDDMMYYYY } from "@/utils/dateFormat";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

const getAuthHeaders = () => {
  if (typeof window === "undefined") return {};
  const token = localStorage.getItem("token") || localStorage.getItem("auth_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export default function OverdueFollowUpsReportPage() {
  const { showToast } = useToast();

  const [minDays, setMinDays] = useState(5);
  const [staffFilter, setStaffFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(15);

  const [isLoading, setIsLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [staffOptions, setStaffOptions] = useState([]);
  const [summary, setSummary] = useState({
    all_overdue: 0,
    days_5_plus: 0,
    days_10_plus: 0,
    days_15_plus: 0,
    days_30_plus: 0,
  });
  const [paginationMeta, setPaginationMeta] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 15,
  });

  const fetchOverdue = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        min_days: minDays,
        user_id: staffFilter,
        priority: priorityFilter,
        page: currentPage,
        per_page: perPage,
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const res = await axios.get(`${API_URL}/reports/overdue-followups`, {
        params,
        headers: getAuthHeaders(),
      });
      if (res?.data?.status) {
        setRows(Array.isArray(res.data.data) ? res.data.data : []);
        if (res.data.summary) setSummary(res.data.summary);
        if (Array.isArray(res.data.staff_options)) setStaffOptions(res.data.staff_options);
        if (res.data.pagination) setPaginationMeta(res.data.pagination);
      }
    } catch (err) {
      showToast(err?.response?.data?.message || "Failed to load overdue follow-ups report.", "error");
    } finally {
      setIsLoading(false);
    }
  }, [minDays, staffFilter, priorityFilter, searchTerm, currentPage, perPage, showToast]);

  useEffect(() => {
    const t = setTimeout(() => {
      fetchOverdue();
    }, 200);
    return () => clearTimeout(t);
  }, [fetchOverdue]);

  const handleReset = () => {
    setMinDays(1);
    setStaffFilter("all");
    setPriorityFilter("all");
    setSearchTerm("");
    setCurrentPage(1);
  };

  const handleExportCsv = () => {
    if (!rows.length) {
      showToast("No overdue records to export.", "warning");
      return;
    }
    const headers = [
      "Customer Name",
      "Mobile",
      "Vehicle",
      "Priority",
      "Executive",
      "Last Follow-Up Date",
      "Last Status",
      "Scheduled Next Date",
      "Overdue Days",
      "Last Notes",
    ];
    const csvRows = [
      headers.join(","),
      ...rows.map((r) =>
        [
          `"${String(r.customer_name || "").replace(/"/g, '""')}"`,
          `"${String(r.customer_phone || "").replace(/"/g, '""')}"`,
          `"${String(r.model_variant || "").replace(/"/g, '""')}"`,
          `"${String(r.priority || "").replace(/"/g, '""')}"`,
          `"${String(r.executive_name || "").replace(/"/g, '""')}"`,
          `"${formatDateDDMMYYYY(r.last_follow_up_date)}"`,
          `"${String(r.last_follow_up_status || "").replace(/"/g, '""')}"`,
          `"${formatDateDDMMYYYY(r.next_follow_up_date)}"`,
          r.overdue_days,
          `"${String(r.last_notes || "").replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `overdue_followups_${minDays}plus_days.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const agingBuckets = [
    { days: 1, label: "All Overdue (1+ Days)", count: summary.all_overdue },
    { days: 5, label: "5+ Days", count: summary.days_5_plus },
    { days: 10, label: "10+ Days", count: summary.days_10_plus },
    { days: 15, label: "15+ Days", count: summary.days_15_plus },
    { days: 30, label: "30+ Days", count: summary.days_30_plus },
  ];

  return (
    <AdminLayout>
      <div className="page-body">
        <div className="page-header-wrapper">
          <div>
            <ul className="breadcrumb-custom">
              <li className="breadcrumb-item">
                <Link href="/admin/dashboard">Home</Link>
              </li>
              <li className="breadcrumb-item">
                <Link href="/admin/reports">Reports &amp; Analytics</Link>
              </li>
              <li className="breadcrumb-item active">Overdue Follow-Ups</li>
            </ul>
            <h1 className="page-title mt-1">Overdue / Missed Follow-Ups Report</h1>
            <p className="text-muted small mb-0">
              Inquiries whose scheduled Next Follow-Up Date was missed and no new follow-up was logged afterwards.
            </p>
          </div>
          <div className="d-flex gap-2 flex-wrap">
            <Link href="/admin/reports/staff-performance" className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1">
              <i className="bi bi-person-lines-fill"></i>
              <span>Staff Work Report</span>
            </Link>
            <button
              type="button"
              className="btn btn-success btn-sm d-flex align-items-center gap-1"
              onClick={handleExportCsv}
              disabled={!rows.length}
            >
              <i className="bi bi-file-earmark-spreadsheet"></i>
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Aging Bucket Cards / Filters */}
        <div className="card border-0 shadow-sm rounded-4 mb-4">
          <div className="card-body p-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <div className="d-flex flex-wrap gap-2">
                {agingBuckets.map((b) => (
                  <button
                    key={b.days}
                    type="button"
                    className={`btn btn-sm d-inline-flex align-items-center gap-2 ${
                      minDays === b.days ? "btn-danger" : "btn-outline-secondary"
                    }`}
                    onClick={() => {
                      setMinDays(b.days);
                      setCurrentPage(1);
                    }}
                  >
                    <span>{b.label}</span>
                    <span className={`badge ${minDays === b.days ? "bg-white text-danger" : "bg-light text-dark border"}`}>
                      {b.count}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
                onClick={handleReset}
              >
                <i className="bi bi-arrow-counterclockwise"></i>
                <span>Reset</span>
              </button>
            </div>

            <div className="row g-2 align-items-end">
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">Min Overdue Days</label>
                <input
                  type="number"
                  min="1"
                  className="form-control form-control-sm"
                  value={minDays}
                  onChange={(e) => {
                    const v = Math.max(1, Number(e.target.value) || 1);
                    setMinDays(v);
                    setCurrentPage(1);
                  }}
                />
              </div>
              <div className="col-6 col-md-3">
                <label className="form-label small fw-semibold mb-1">Staff Member</label>
                <select
                  className="form-select form-select-sm"
                  value={staffFilter}
                  onChange={(e) => {
                    setStaffFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All Staff Members</option>
                  {staffOptions.map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">Priority</label>
                <select
                  className="form-select form-select-sm"
                  value={priorityFilter}
                  onChange={(e) => {
                    setPriorityFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All Priorities</option>
                  <option value="hot">Hot</option>
                  <option value="warm">Warm</option>
                  <option value="cold">Cold</option>
                </select>
              </div>
              <div className="col-12 col-md-5">
                <label className="form-label small fw-semibold mb-1">Search Customer / Executive</label>
                <div className="input-group input-group-sm">
                  <span className="input-group-text bg-white">
                    <i className="bi bi-search text-muted"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Search customer, phone, vehicle or executive..."
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setCurrentPage(1);
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Overdue Table */}
        <div className="card border-0 shadow-sm rounded-4">
          <div className="card-header bg-white py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
            <h6 className="fw-bold mb-0">
              <i className="bi bi-exclamation-triangle-fill text-danger me-2"></i>
              Missed Follow-Ups ({minDays}+ Days Overdue)
            </h6>
            <span className="badge bg-danger-subtle text-danger border border-danger-subtle">
              {paginationMeta.total} Inquiries Pending Follow-Up
            </span>
          </div>
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light small text-uppercase text-secondary">
                <tr>
                  <th>No</th>
                  <th>Customer</th>
                  <th>Vehicle &amp; Priority</th>
                  <th>Executive</th>
                  <th>Last Follow-Up</th>
                  <th>Missed Due Date</th>
                  <th className="text-center">Overdue By</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan="8" className="text-center py-4 text-muted">
                      <CustomLoader variant="inline" className="me-2" />
                      Loading overdue follow-ups...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="text-center py-4 text-muted">
                      No overdue follow-ups found for {minDays}+ days.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={r.follow_up_id}>
                      <td className="text-muted small">{(currentPage - 1) * perPage + idx + 1}</td>
                      <td>
                        <Link href={`/admin/leads/${r.lead_id}`} className="fw-bold text-primary text-decoration-none">
                          {r.customer_name}
                        </Link>
                        <div className="small text-muted">{r.customer_phone}</div>
                      </td>
                      <td>
                        <div className="small fw-semibold text-dark">{r.model_variant}</div>
                        <span
                          className={`badge ui-text-fs-11 ${
                            String(r.priority).toLowerCase() === "hot"
                              ? "bg-danger-subtle text-danger"
                              : String(r.priority).toLowerCase() === "cold"
                                ? "bg-info-subtle text-info"
                                : "bg-warning-subtle text-warning"
                          }`}
                        >
                          {r.priority}
                        </span>
                      </td>
                      <td>
                        <div className="fw-semibold text-dark small">{r.executive_name}</div>
                        {r.executive_role && <small className="text-muted">{r.executive_role}</small>}
                      </td>
                      <td>
                        <div className="small fw-semibold">{formatDateDDMMYYYY(r.last_follow_up_date)}</div>
                        <span className="badge bg-light text-dark border ui-text-fs-11">{r.last_follow_up_status}</span>
                        {r.last_notes && (
                          <div className="text-muted text-truncate" style={{ maxWidth: "220px", fontSize: "11px" }} title={r.last_notes}>
                            {r.last_notes}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className="fw-semibold text-danger small">
                          <i className="bi bi-calendar-x me-1"></i>
                          {formatDateDDMMYYYY(r.next_follow_up_date)}
                        </span>
                      </td>
                      <td className="text-center">
                        <span
                          className={`badge px-2 py-1 ${
                            r.overdue_days >= 15
                              ? "bg-danger text-white"
                              : r.overdue_days >= 10
                                ? "bg-danger-subtle text-danger border border-danger-subtle"
                                : "bg-warning-subtle text-dark border border-warning-subtle"
                          }`}
                        >
                          {r.overdue_days} {r.overdue_days === 1 ? "Day" : "Days"} Overdue
                        </span>
                      </td>
                      <td className="text-end">
                        <Link href={`/admin/leads/${r.lead_id}`} className="btn btn-sm btn-outline-primary">
                          <i className="bi bi-box-arrow-up-right me-1"></i>View Inquiry
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {!isLoading && paginationMeta.total > 0 && (
            <div className="card-footer bg-white border-top py-3">
              <Pagination
                currentPage={paginationMeta.current_page}
                lastPage={paginationMeta.last_page}
                total={paginationMeta.total}
                perPage={perPage}
                onPageChange={(page) => setCurrentPage(page)}
                onPerPageChange={(newPerPage) => {
                  setPerPage(newPerPage);
                  setCurrentPage(1);
                }}
                itemName="inquiries"
              />
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
