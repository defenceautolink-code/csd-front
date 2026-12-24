"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import axios from "axios";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import DateInput from "@/components/common/DateInput";
import CustomLoader from "@/components/common/CustomLoader";
import Pagination from "@/components/common/Pagination";
import { formatDateDDMMYYYY, getTodayIsoDate } from "@/utils/dateFormat";
import { formatIndianCurrency } from "@/utils/numberToWords";
import { getRoleBadgeClass } from "@/utils/auth";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

const getAuthHeaders = () => {
  if (typeof window === "undefined") return {};
  const token = localStorage.getItem("token") || localStorage.getItem("auth_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const toLocalIso = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export default function StaffPerformanceReportPage() {
  const { showToast } = useToast();
  const today = getTodayIsoDate();

  const [preset, setPreset] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [staffFilter, setStaffFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [staffOptions, setStaffOptions] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [paginationMeta, setPaginationMeta] = useState({
    current_page: 1,
    last_page: 1,
    total: 0,
    per_page: 10,
  });
  const [summary, setSummary] = useState({
    new_inquiries: 0,
    lost_drop_inquiries: 0,
    total_follow_ups: 0,
    call_follow_ups: 0,
    recordings_uploaded: 0,
    quotations_sent: 0,
    quotations_amount: 0,
    deals_booked: 0,
    deals_amount: 0,
    delivered_count: 0,
  });

  // Detail Modal State
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState("inquiries");
  const [detailData, setDetailData] = useState({
    staff: null,
    inquiries: [],
    follow_ups: [],
    quotations: [],
    deals: [],
  });

  const applyPreset = (key) => {
    const now = new Date();
    setPreset(key);
    setCurrentPage(1);
    if (key === "today") {
      const t = toLocalIso(now);
      setFromDate(t);
      setToDate(t);
    } else if (key === "yesterday") {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const yStr = toLocalIso(y);
      setFromDate(yStr);
      setToDate(yStr);
    } else if (key === "this_week") {
      const day = now.getDay();
      const diff = day === 0 ? 6 : day - 1;
      const mon = new Date(now);
      mon.setDate(now.getDate() - diff);
      setFromDate(toLocalIso(mon));
      setToDate(toLocalIso(now));
    } else if (key === "this_month") {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(toLocalIso(first));
      setToDate(toLocalIso(now));
    } else if (key === "last_month") {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      setFromDate(toLocalIso(first));
      setToDate(toLocalIso(last));
    } else if (key === "all") {
      setFromDate("");
      setToDate("");
    }
  };

  const handleResetFilters = () => {
    setPreset("all");
    setFromDate("");
    setToDate("");
    setRoleFilter("all");
    setStaffFilter("all");
    setSearchTerm("");
    setCurrentPage(1);
  };

  const fetchReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        role: roleFilter,
        user_id: staffFilter,
        page: currentPage,
        per_page: perPage,
      };
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;
      if (!fromDate && !toDate) params.all_dates = 1;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const res = await axios.get(`${API_URL}/reports/staff-performance`, {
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
      showToast(err?.response?.data?.message || "Failed to load staff performance report.", "error");
    } finally {
      setIsLoading(false);
    }
  }, [fromDate, toDate, roleFilter, staffFilter, searchTerm, currentPage, perPage, showToast]);

  useEffect(() => {
    const t = setTimeout(() => {
      fetchReport();
    }, 200);
    return () => clearTimeout(t);
  }, [fetchReport]);

  const openStaffDetail = async (row) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailTab("inquiries");
    setDetailData({
      staff: { id: row.user_id, name: row.name, role: row.role, phone: row.phone },
      inquiries: [],
      follow_ups: [],
      quotations: [],
      deals: [],
    });
    try {
      const params = {};
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;
      if (!fromDate && !toDate) params.all_dates = 1;
      const res = await axios.get(`${API_URL}/reports/staff-performance/${row.user_id}`, {
        params,
        headers: getAuthHeaders(),
      });
      if (res?.data?.status) {
        setDetailData({
          staff: res.data.staff || { id: row.user_id, name: row.name, role: row.role },
          inquiries: Array.isArray(res.data.inquiries) ? res.data.inquiries : [],
          follow_ups: Array.isArray(res.data.follow_ups) ? res.data.follow_ups : [],
          quotations: Array.isArray(res.data.quotations) ? res.data.quotations : [],
          deals: Array.isArray(res.data.deals) ? res.data.deals : [],
        });
      }
    } catch (err) {
      showToast(err?.response?.data?.message || "Failed to load staff activity details.", "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExportCsv = () => {
    if (!rows.length) {
      showToast("No records to export.", "warning");
      return;
    }
    const headers = [
      "Staff Name",
      "Role",
      "New Inquiries",
      "Follow-Ups",
      "Call Follow-Ups (Rec Eligible)",
      "Recordings Uploaded",
      "Quotations Sent",
      "Quotation Value",
      "Deals Booked",
      "Deal Value",
      "Delivered",
      "Lost / Drop",
      "Conversion %",
    ];
    const csvRows = [
      headers.join(","),
      ...rows.map((r) =>
        [
          `"${String(r.name || "").replace(/"/g, '""')}"`,
          `"${String(r.role || "").replace(/"/g, '""')}"`,
          r.new_inquiries,
          r.total_follow_ups,
          r.call_follow_ups,
          r.recordings_uploaded,
          r.quotations_sent,
          r.quotations_amount,
          r.deals_booked,
          r.deals_amount,
          r.delivered_count,
          r.lost_drop_inquiries,
          `${r.conversion_pct}%`,
        ].join(",")
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `staff_work_report_${fromDate || "all"}_to_${toDate || "all"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AdminLayout>
      <div className="page-body">
        {/* Header */}
        <div className="page-header-wrapper">
          <div>
            <ul className="breadcrumb-custom">
              <li className="breadcrumb-item">
                <Link href="/admin/dashboard">Home</Link>
              </li>
              <li className="breadcrumb-item">
                <Link href="/admin/reports">Reports &amp; Analytics</Link>
              </li>
              <li className="breadcrumb-item active">Staff Work Report</li>
            </ul>
            <h1 className="page-title mt-1">Staff Work &amp; Performance Report</h1>
            {/* i */}
          </div>
          <div className="d-flex gap-2 flex-wrap">
            {/* <Link href="/admin/reports" className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1">
              <i className="bi bi-arrow-left"></i>
              <span>Back to Analytics</span>
            </Link> */}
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
        </div>de

        {/* Filter Bar */}
        <div className="card border-0 shadow-sm rounded-4 mb-4">
          <div className="card-body p-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <div className="d-flex flex-wrap gap-2">
                {[
                  { key: "today", label: "Today" },
                  { key: "yesterday", label: "Yesterday" },
                  { key: "this_week", label: "This Week" },
                  { key: "this_month", label: "This Month" },
                  { key: "last_month", label: "Last Month" },
                  { key: "all", label: "All (Clear Date)" },
                ].map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className={`btn btn-sm ${preset === p.key ? "btn-primary" : "btn-outline-secondary"}`}
                    onClick={() => applyPreset(p.key)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
                onClick={handleResetFilters}
                title="Reset Date, Role, Staff & Search"
              >
                <i className="bi bi-arrow-counterclockwise"></i>
                <span>Reset</span>
              </button>
            </div>

            <div className="row g-2 align-items-end">
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">From Date</label>
                <DateInput
                  className="form-control form-control-sm"
                  value={fromDate}
                  onChange={(e) => {
                    setPreset("custom");
                    setFromDate(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">To Date</label>
                <DateInput
                  className="form-control form-control-sm"
                  value={toDate}
                  onChange={(e) => {
                    setPreset("custom");
                    setToDate(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">Role</label>
                <select
                  className="form-select form-select-sm"
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setStaffFilter("all");
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All Staff</option>
                  <option value="sales_executive">Sales Executive</option>
                  <option value="sales_manager">Sales Manager</option>
                  <option value="backoffice">Backoffice</option>
                </select>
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
              <div className="col-12 col-md-3">
                <label className="form-label small fw-semibold mb-1">Search Staff</label>
                <div className="input-group input-group-sm">
                  <span className="input-group-text bg-white">
                    <i className="bi bi-search text-muted"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Search name or mobile..."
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

        {/* Summary KPI Cards */}
        <div className="row row-cols-2 row-cols-md-3 row-cols-xl-6 g-3 mb-4">
          <div className="col">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <span className="text-muted small fw-bold text-uppercase">New Inquiries</span>
              <div className="fs-3 fw-bolder text-primary mt-1">{summary.new_inquiries}</div>
              <small className="text-muted">In selected period</small>
            </div>
          </div>
          <div className="col">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <span className="text-muted small fw-bold text-uppercase">Follow-Ups</span>
              <div className="fs-3 fw-bolder text-warning mt-1">{summary.total_follow_ups}</div>
              <small className="text-muted">Rec: {summary.recordings_uploaded} / {summary.call_follow_ups}</small>
            </div>
          </div>
          <div className="col">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <span className="text-muted small fw-bold text-uppercase">Quotations Sent</span>
              <div className="fs-3 fw-bolder text-info mt-1">{summary.quotations_sent}</div>
              <small className="text-muted">₹{formatIndianCurrency(summary.quotations_amount)}</small>
            </div>
          </div>
          <div className="col">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <span className="text-muted small fw-bold text-uppercase">Deals Booked</span>
              <div className="fs-3 fw-bolder text-success mt-1">{summary.deals_booked}</div>
              <small className="text-muted">₹{formatIndianCurrency(summary.deals_amount)}</small>
            </div>
          </div>
          <div className="col">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <span className="text-muted small fw-bold text-uppercase">Delivered</span>
              <div className="fs-3 fw-bolder text-dark mt-1">{summary.delivered_count}</div>
              <small className="text-muted">Completed deliveries</small>
            </div>
          </div>
          <div className="col">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <span className="text-muted small fw-bold text-uppercase">Lost / Drop</span>
              <div className="fs-3 fw-bolder text-danger mt-1">{summary.lost_drop_inquiries}</div>
              <small className="text-muted">Closed inquiries</small>
            </div>
          </div>
        </div>

        {/* Staff Performance Table */}
        <div className="card border-0 shadow-sm rounded-4">
          <div className="card-header bg-white py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
            <h6 className="fw-bold mb-0">
              <i className="bi bi-people-fill text-primary me-2"></i>
              Executive-Wise Work Breakdown
            </h6>
            <span className="badge bg-light text-dark border">
              {fromDate ? formatDateDDMMYYYY(fromDate) : "All"} to {toDate ? formatDateDDMMYYYY(toDate) : "All"}
            </span>
          </div>
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light small text-uppercase text-secondary">
                <tr>
                  <th>No</th>
                  <th>Staff Member</th>
                  <th className="text-center">New Inquiries</th>
                  <th className="text-center">Follow-Ups</th>
                  <th className="text-center">Recordings</th>
                  <th className="text-center">Quotations</th>
                  <th className="text-center">Deals Booked</th>
                  <th className="text-center">Delivered</th>
                  <th className="text-center">Lost / Drop</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan="10" className="text-center py-4 text-muted">
                      <CustomLoader variant="inline" className="me-2" />
                      Loading staff performance...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan="10" className="text-center py-4 text-muted">
                      No staff records found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={r.user_id}>
                      <td className="text-muted small">{(currentPage - 1) * perPage + idx + 1}</td>
                      <td>
                        <div className="fw-bold text-dark">{r.name}</div>
                        <div className="d-flex align-items-center gap-2 mt-1">
                          <span className={`badge ${getRoleBadgeClass(r.role)} ui-text-fs-11`}>{r.role}</span>
                          {r.phone && <small className="text-muted">{r.phone}</small>}
                        </div>
                      </td>
                      <td className="text-center fw-bold text-primary">{r.new_inquiries}</td>
                      <td className="text-center">
                        <div className="fw-bold">{r.total_follow_ups}</div>
                        {r.total_follow_ups > 0 && (
                          <small className="text-muted d-block" style={{ fontSize: "11px" }}>
                            Int:{r.interested_count} • QR:{r.quotation_req_count} • Neg:{r.negotiation_count}
                          </small>
                        )}
                      </td>
                      <td className="text-center">
                        <span
                          className={`badge ${r.call_follow_ups === 0
                            ? "bg-light text-muted border"
                            : r.recordings_uploaded >= r.call_follow_ups
                              ? "bg-success-subtle text-success"
                              : "bg-danger-subtle text-danger"
                            }`}
                        >
                          {r.recordings_uploaded} / {r.call_follow_ups}
                        </span>
                      </td>
                      <td className="text-center">
                        <div className="fw-bold text-info-emphasis">{r.quotations_sent}</div>
                        {r.quotations_amount > 0 && (
                          <small className="text-muted">₹{formatIndianCurrency(r.quotations_amount)}</small>
                        )}
                      </td>
                      <td className="text-center">
                        <div className="fw-bold text-success">{r.deals_booked}</div>
                        {r.deals_amount > 0 && (
                          <small className="text-muted">₹{formatIndianCurrency(r.deals_amount)}</small>
                        )}
                      </td>
                      <td className="text-center fw-bold">{r.delivered_count}</td>
                      <td className="text-center text-danger fw-semibold">{r.lost_drop_inquiries}</td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => openStaffDetail(r)}
                        >
                          <i className="bi bi-eye me-1"></i>View
                        </button>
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
                itemName="staff"
              />
            </div>
          )}
        </div>

        {/* Staff Activity Detail Modal */}
        {detailOpen && (
          <div className="modal fade show d-block ui-box-bg-11" tabIndex="-1">
            <div className="modal-dialog modal-xl modal-dialog-scrollable">
              <div className="modal-content">
                <div className="modal-header">
                  <div>
                    <h5 className="modal-title fw-bold mb-0">
                      {detailData.staff?.name || "Staff"} — Work Details
                    </h5>
                    <small className="text-white">
                      {detailData.staff?.role} • {fromDate ? formatDateDDMMYYYY(fromDate) : "All"} to {toDate ? formatDateDDMMYYYY(toDate) : "All"}
                    </small>
                  </div>
                  <button type="button" className="btn-close" onClick={() => setDetailOpen(false)}></button>
                </div>
                <div className="modal-body">
                  <ul className="nav nav-pills mb-3 gap-2">
                    <li className="nav-item">
                      <button
                        type="button"
                        className={`nav-link btn-sm ${detailTab === "inquiries" ? "active text-white" : "text-dark"}`}
                        onClick={() => setDetailTab("inquiries")}
                      >
                        Inquiries ({detailData.inquiries.length})
                      </button>
                    </li>
                    <li className="nav-item">
                      <button
                        type="button"
                        className={`nav-link btn-sm ${detailTab === "follow_ups" ? "active text-white" : "text-dark"}`}
                        onClick={() => setDetailTab("follow_ups")}
                      >
                        Follow-Ups ({detailData.follow_ups.length})
                      </button>
                    </li>
                    <li className="nav-item">
                      <button
                        type="button"
                        className={`nav-link btn-sm ${detailTab === "quotations" ? "active text-white" : "text-dark"}`}
                        onClick={() => setDetailTab("quotations")}
                      >
                        Quotations ({detailData.quotations.length})
                      </button>
                    </li>
                    <li className="nav-item">
                      <button
                        type="button"
                        className={`nav-link btn-sm ${detailTab === "deals" ? "active text-white" : "text-dark"}`}
                        onClick={() => setDetailTab("deals")}
                      >
                        Deals ({detailData.deals.length})
                      </button>
                    </li>
                  </ul>

                  {detailLoading ? (
                    <div className="text-center py-4 text-muted">
                      <CustomLoader variant="inline" className="me-2" />
                      Loading staff activity...
                    </div>
                  ) : detailTab === "inquiries" ? (
                    detailData.inquiries.length === 0 ? (
                      <p className="text-muted small mb-0">No inquiries in this date range.</p>
                    ) : (
                      <div className="table-responsive">
                        <table className="table table-sm align-middle">
                          <thead className="table-light small">
                            <tr>
                              <th>Date</th>
                              <th>Customer</th>
                              <th>Mobile</th>
                              <th>Vehicle</th>
                              <th>Priority</th>
                              <th>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detailData.inquiries.map((inq) => (
                              <tr key={inq.id}>
                                <td>{formatDateDDMMYYYY(inq.created_at)}</td>
                                <td className="fw-semibold">{inq.name}</td>
                                <td>{inq.phone || "-"}</td>
                                <td>{inq.model_variant || "-"}</td>
                                <td>{inq.priority || "-"}</td>
                                <td><span className="badge bg-light text-dark border">{inq.status_name || "New"}</span></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  ) : detailTab === "follow_ups" ? (
                    detailData.follow_ups.length === 0 ? (
                      <p className="text-muted small mb-0">No follow-ups logged in this date range.</p>
                    ) : (
                      <div className="table-responsive">
                        <table className="table table-sm align-middle">
                          <thead className="table-light small">
                            <tr>
                              <th>Date &amp; Time</th>
                              <th>Customer</th>
                              <th>Status</th>
                              <th>Notes</th>
                              <th>Next Date</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detailData.follow_ups.map((fu) => (
                              <tr key={fu.id}>
                                <td>{formatDateDDMMYYYY(fu.follow_up_date)} {fu.follow_up_time || ""}</td>
                                <td className="fw-semibold">{fu.lead?.name || "-"}</td>
                                <td><span className="badge bg-light text-dark border">{fu.status}</span></td>
                                <td className="small text-muted">{fu.notes || "-"}</td>
                                <td>{formatDateDDMMYYYY(fu.next_follow_up_date)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  ) : detailTab === "quotations" ? (
                    detailData.quotations.length === 0 ? (
                      <p className="text-muted small mb-0">No quotations created in this date range.</p>
                    ) : (
                      <div className="table-responsive">
                        <table className="table table-sm align-middle">
                          <thead className="table-light small">
                            <tr>
                              <th>Date</th>
                              <th>Quotation #</th>
                              <th>Customer</th>
                              <th>Subject</th>
                              <th>Amount</th>
                              <th>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detailData.quotations.map((q) => (
                              <tr key={q.id}>
                                <td>{formatDateDDMMYYYY(q.quotation_date || q.created_at)}</td>
                                <td className="font-monospace fw-bold">{q.quotation_number}</td>
                                <td>{q.customer_name || q.lead?.name || "-"}</td>
                                <td className="small">{q.subject || "-"}</td>
                                <td className="fw-bold">₹{formatIndianCurrency(q.grand_total)}</td>
                                <td><span className="badge bg-light text-dark border">{q.status}</span></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  ) : detailData.deals.length === 0 ? (
                    <p className="text-muted small mb-0">No deals booked in this date range.</p>
                  ) : (
                    <div className="table-responsive">
                      <table className="table table-sm align-middle">
                        <thead className="table-light small">
                          <tr>
                            <th>Booking Date</th>
                            <th>Deal #</th>
                            <th>Customer</th>
                            <th>Vehicle</th>
                            <th>Amount</th>
                            <th>Stage</th>
                            <th>Delivery Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailData.deals.map((d) => (
                            <tr key={d.id}>
                              <td>{formatDateDDMMYYYY(d.booking_date || d.created_at)}</td>
                              <td className="font-monospace fw-bold">{d.deal_number}</td>
                              <td>{d.customer_name || "-"}</td>
                              <td>{d.model_variant || "-"}</td>
                              <td className="fw-bold text-success">₹{formatIndianCurrency(d.net_amount || d.total_amount)}</td>
                              <td><span className="badge bg-light text-dark border">{d.deal_status}</span></td>
                              <td>{formatDateDDMMYYYY(d.expected_delivery_date)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setDetailOpen(false)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
