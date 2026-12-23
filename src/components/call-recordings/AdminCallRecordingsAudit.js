"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import Pagination from "@/components/common/Pagination";
import callRecordingApi from "@/services/callRecordingApi";
import CallRecordingAudioPlayer from "@/components/call-recordings/CallRecordingAudioPlayer";
import { getRoleDashboardPath, getRoleBadgeClass, normalizeRole } from "@/utils/auth";
import { isRecordingEligibleStatus, isSystemFollowUpType } from "@/utils/followUpOptions";
import CustomLoader from "@/components/common/CustomLoader";
import useAsyncAction from "@/utils/useAsyncAction";
import DateInput from "@/components/common/DateInput";

const formatDateLocal = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const getTodayDate = () => formatDateLocal(new Date());

const getYesterdayDate = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatDateLocal(d);
};

const formatBytes = (bytes) => {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
};

const getReviewBadge = (status) => {
  switch (status) {
    case "verified":
      return (
        <span className="badge bg-success-subtle text-success border border-success-subtle">
          <i className="bi bi-check-circle-fill me-1"></i>Verified
        </span>
      );
    case "flagged":
      return (
        <span className="badge bg-danger-subtle text-danger border border-danger-subtle">
          <i className="bi bi-flag-fill me-1"></i>Flagged
        </span>
      );
    default:
      return (
        <span className="badge bg-warning-subtle text-warning border border-warning-subtle">
          <i className="bi bi-hourglass-split me-1"></i>Pending
        </span>
      );
  }
};

const getComplianceBadge = (row) => {
  if (row.compliance_status === "complete") {
    return (
      <span className="badge bg-success-subtle text-success border border-success-subtle">
        <i className="bi bi-check-circle-fill me-1"></i>
        Complete ({row.recordings_uploaded}/{row.call_follow_ups})
      </span>
    );
  }
  if (row.compliance_status === "missing") {
    return (
      <span className="badge bg-danger-subtle text-danger border border-danger-subtle">
        <i className="bi bi-exclamation-triangle-fill me-1"></i>
        {row.missing_count} Missing ({row.recordings_uploaded}/{row.call_follow_ups})
      </span>
    );
  }
  if (row.compliance_status === "uploaded") {
    return (
      <span className="badge bg-info-subtle text-info border border-info-subtle">
        <i className="bi bi-mic-fill me-1"></i>
        {row.recordings_uploaded} Uploaded
      </span>
    );
  }
  return <span className="badge bg-secondary-subtle text-secondary">No Calls Logged</span>;
};

export default function AdminCallRecordingsAudit() {
  const { run, isPending } = useAsyncAction();
  const { showToast } = useToast();

  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState("summary"); // "summary" | "recordings"

  // Filters
  const [fromDate, setFromDate] = useState(getTodayDate());
  const [toDate, setToDate] = useState(getTodayDate());
  const [roleFilter, setRoleFilter] = useState("");
  const [staffFilter, setStaffFilter] = useState("all");
  const [staffOptions, setStaffOptions] = useState([]);
  const [reviewStatusFilter, setReviewStatusFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");

  // Summary data
  const [summaryRows, setSummaryRows] = useState([]);
  const [summaryPage, setSummaryPage] = useState(1);
  const [summaryPerPage, setSummaryPerPage] = useState(10);
  const [kpis, setKpis] = useState({
    total_staff: 0,
    total_follow_ups: 0,
    total_call_follow_ups: 0,
    total_recordings: 0,
    total_missing: 0,
    staff_with_missing: 0,
    pending_review: 0,
    verified_count: 0,
    flagged_count: 0,
  });
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);

  // All recordings data
  const [recordings, setRecordings] = useState([]);
  const [pagination, setPagination] = useState({ current_page: 1, last_page: 1, total: 0 });
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(15);
  const [isLoadingRecordings, setIsLoadingRecordings] = useState(false);

  // Staff Detail Modal
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [staffDetail, setStaffDetail] = useState({
    staff: null,
    follow_ups: [],
    recordings: [],
  });

  // Review Remark Modal
  const [reviewTarget, setReviewTarget] = useState(null); // { recording, nextStatus }
  const [reviewRemark, setReviewRemark] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  // Delete Older Than 1 Month Modal
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupLoadingPreview, setCleanupLoadingPreview] = useState(false);
  const [cleanupDeleting, setCleanupDeleting] = useState(false);
  const [cleanupInfo, setCleanupInfo] = useState({ cutoffDate: "", count: 0 });

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("user");
        if (stored) setCurrentUser(JSON.parse(stored));
      } catch (_) { }
    }
  }, []);

  const buildDateParams = () => {
    const p = {};
    if (fromDate) p.from_date = fromDate;
    if (toDate) p.to_date = toDate;
    return p;
  };

  const loadSummary = async () => {
    setIsLoadingSummary(true);
    try {
      const params = {
        ...buildDateParams(),
        role: roleFilter || "all",
      };
      if (staffFilter && staffFilter !== "all") {
        params.user_id = staffFilter;
      }
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const res = await callRecordingApi.getSummary(params);
      if (res?.status) {
        setSummaryRows(Array.isArray(res.data) ? res.data : []);
        setSummaryPage(1);
        if (Array.isArray(res.staff_options)) {
          setStaffOptions(res.staff_options);
        }
        if (res.kpis) setKpis(res.kpis);
      }
    } catch (err) {
      showToast(err?.response?.data?.message || "Failed to load daily audit summary.", "error");
    } finally {
      setIsLoadingSummary(false);
    }
  };

  const loadRecordings = async (page = currentPage) => {
    setIsLoadingRecordings(true);
    try {
      const params = {
        ...buildDateParams(),
        role: roleFilter || "all",
        review_status: reviewStatusFilter,
        page,
        per_page: perPage,
      };
      if (staffFilter && staffFilter !== "all") {
        params.user_id = staffFilter;
      }
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const res = await callRecordingApi.getRecordings(params);
      if (res?.status) {
        setRecordings(Array.isArray(res.data) ? res.data : []);
        setPagination(res.pagination || { current_page: 1, last_page: 1, total: 0 });
      }
    } catch (err) {
      showToast(err?.response?.data?.message || "Failed to load recordings.", "error");
    } finally {
      setIsLoadingRecordings(false);
    }
  };

  useEffect(() => {
    loadSummary();
    if (activeTab === "recordings") {
      loadRecordings(currentPage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromDate, toDate, roleFilter, staffFilter, activeTab, reviewStatusFilter, currentPage, perPage]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setCurrentPage(1);
    loadSummary();
    if (activeTab === "recordings") {
      loadRecordings(1);
    }
  };

  const handleOpenStaffDetail = async (row) => {
    setDetailModalOpen(true);
    setDetailLoading(true);
    setStaffDetail({ staff: row, date: row.date || null, follow_ups: [], recordings: [] });
    try {
      const detailParams = row.date ? { date: row.date } : buildDateParams();
      const res = await callRecordingApi.getStaffDetail(row.user_id, detailParams);
      if (res?.status) {
        setStaffDetail({
          staff: res.staff || row,
          date: row.date || null,
          follow_ups: Array.isArray(res.follow_ups) ? res.follow_ups : [],
          recordings: Array.isArray(res.recordings) ? res.recordings : [],
        });
      }
    } catch (err) {
      showToast(err?.response?.data?.message || "Failed to load staff detail.", "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleQuickReview = async (rec, nextStatus, remark = "") => {
    try {
      const res = await callRecordingApi.reviewRecording(rec.id, {
        review_status: nextStatus,
        review_remark: remark,
      });
      if (res?.status) {
        showToast(`Recording marked as ${nextStatus}.`, "success");
        const updated = res.data;
        setRecordings((prev) => prev.map((r) => (r.id === rec.id ? updated : r)));
        setStaffDetail((prev) => ({
          ...prev,
          recordings: prev.recordings.map((r) => (r.id === rec.id ? updated : r)),
        }));
        loadSummary();
      }
    } catch (err) {
      showToast(err?.response?.data?.message || "Failed to update status.", "error");
    }
  };

  const submitReviewModal = async (e) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setIsSubmittingReview(true);
    await handleQuickReview(reviewTarget.recording, reviewTarget.nextStatus, reviewRemark.trim());
    setIsSubmittingReview(false);
    setReviewTarget(null);
    setReviewRemark("");
  };

  const handleOpenCleanupModal = async () => {
    setCleanupModalOpen(true);
    setCleanupLoadingPreview(true);
    setCleanupInfo({ cutoffDate: "", count: 0 });
    try {
      const res = await callRecordingApi.deleteOlderThanMonth(true);
      if (res?.status) {
        setCleanupInfo({
          cutoffDate: res.cutoff_date || "",
          count: Number(res.count || 0),
        });
      }
    } catch (err) {
      showToast(err?.response?.data?.message || "Failed to check old recordings.", "error");
      setCleanupModalOpen(false);
    } finally {
      setCleanupLoadingPreview(false);
    }
  };

  const handleConfirmCleanup = async () => {
    setCleanupDeleting(true);
    try {
      const res = await callRecordingApi.deleteOlderThanMonth(false);
      if (res?.status) {
        showToast(
          res.message || `Deleted ${res.deleted_count || 0} recording(s) before ${res.cutoff_date}.`,
          "success"
        );
        setCleanupModalOpen(false);
        setCurrentPage(1);
        loadSummary();
        if (activeTab === "recordings") {
          loadRecordings(1);
        }
      }
    } catch (err) {
      showToast(err?.response?.data?.message || "Failed to delete old recordings.", "error");
    } finally {
      setCleanupDeleting(false);
    }
  };

  const dashboardHref = getRoleDashboardPath(currentUser?.role);
  const roleNorm = normalizeRole(currentUser?.role);
  const isSalesManager = roleNorm === "sales_manager" || roleNorm === "manager";

  return (
    <AdminLayout>
      <div className="container-fluid py-3 px-2 px-md-4">
        {/* Header */}
        <div className="page-header-wrapper mb-4">
          <div>
            <ul className="breadcrumb-custom">
              <li className="breadcrumb-item">
                <Link href={dashboardHref}>Home</Link>
              </li>
              <li className="breadcrumb-item active">Call Recordings Audit</li>
            </ul>
            <h1 className="page-title mt-1">Follow-Up Call Recordings Audit</h1>
            <p className="text-muted small mb-0">
              Monitor Sales Manager, Sales Executive &amp; Backoffice daily follow-up calls vs uploaded call recordings.
            </p>
          </div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-outline-danger btn-sm fw-semibold"
              onClick={handleOpenCleanupModal}
            >
              <i className="bi bi-trash3 me-1"></i>
              Delete Older Than 1 Month
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="row g-3 mb-4 row-cols-2 row-cols-md-4">
          <div className="col">
            <div className="card h-100 border-0 shadow-sm ui-box-bordered-3">
              <div className="card-body">
                <div className="text-muted small fw-semibold">Call Follow-Ups Logged</div>
                <div className="fs-3 fw-bold mt-1 text-primary">{kpis.total_call_follow_ups}</div>
                <div className="small text-muted">
                  All Follow-ups: {kpis.total_follow_ups}
                </div>
              </div>
            </div>
          </div>

          <div className="col">
            <div className="card h-100 border-0 shadow-sm ui-box-bordered-4">
              <div className="card-body">
                <div className="text-muted small fw-semibold">Recordings Uploaded</div>
                <div className="fs-3 fw-bold mt-1 text-success">{kpis.total_recordings}</div>
                <div className="small text-muted">Across {kpis.total_staff} staff</div>
              </div>
            </div>
          </div>

          <div className="col">
            <div className="card h-100 border-0 shadow-sm admin-call-recordings-audit-box">
              <div className="card-body">
                <div className="text-muted small fw-semibold">Missing Recordings</div>
                <div className={`fs-3 fw-bold mt-1 ${kpis.total_missing > 0 ? "text-danger" : "text-success"}`}>
                  {kpis.total_missing}
                </div>
                <div className="small text-muted">
                  {kpis.staff_with_missing} staff with gap
                </div>
              </div>
            </div>
          </div>

          <div className="col">
            <div className="card h-100 border-0 shadow-sm ui-box-bordered-5">
              <div className="card-body">
                <div className="text-muted small fw-semibold">Audit Progress</div>
                <div className="mt-2 d-flex flex-wrap gap-1">
                  <span className="badge bg-warning-subtle text-warning">{kpis.pending_review} Pending</span>
                  <span className="badge bg-success-subtle text-success">{kpis.verified_count} Verified</span>
                  <span className="badge bg-danger-subtle text-danger">{kpis.flagged_count} Flagged</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="card border-0 shadow-sm mb-4">
          <div className="card-body">
            <form onSubmit={handleSearchSubmit} className="row g-3 align-items-end">
              <div className="col-md-2">
                <label className="form-label small fw-semibold mb-1">From Date</label>
                <DateInput
                  
                  className="form-control form-control-sm"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>

              <div className="col-md-2">
                <label className="form-label small fw-semibold mb-1">To Date</label>
                <DateInput
                  
                  className="form-control form-control-sm"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>

              <div className="col-md-2">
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
                  <option value="">Select Role</option>
                  <option value="sales_executive">Sales Executive</option>
                  <option value="sales_manager">Sales Manager</option>
                  <option value="receptionist">Backoffice</option>
                  <option value="all">All Staff</option>
                </select>
              </div>

              <div className="col-md-2">
                <label className="form-label small fw-semibold mb-1">Staff Member</label>
                <select
                  className="form-select form-select-sm"
                  value={staffFilter}
                  onChange={(e) => {
                    setStaffFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">
                    {roleFilter === "sales_executive"
                      ? "All Sales Executives"
                      : roleFilter === "sales_manager"
                        ? "All Sales Managers"
                        : roleFilter === "receptionist"
                          ? "All Backoffice"
                          : "All Staff Members"}
                  </option>
                  {staffOptions.map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.name}
                      {(!roleFilter || roleFilter === "all") && u.role ? ` (${u.role})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {activeTab === "recordings" && (
                <div className="col-md-2">
                  <label className="form-label small fw-semibold mb-1">Review Status</label>
                  <select
                    className="form-select form-select-sm"
                    value={reviewStatusFilter}
                    onChange={(e) => {
                      setReviewStatusFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                  >
                    <option value="all">All Status</option>
                    <option value="pending">Pending</option>
                    <option value="verified">Verified</option>
                    <option value="flagged">Flagged</option>
                  </select>
                </div>
              )}

              <div className={activeTab === "recordings" ? "col-md-2" : "col-md-4"}>
                <label className="form-label small fw-semibold mb-1">Search</label>
                <div className="input-group input-group-sm">
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Staff name, file, phone..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary">
                    <i className="bi bi-search"></i>
                  </button>
                </div>
              </div>

              {/* Quick Date Shortcuts below From Date / To Date */}
              <div className="col-12 pt-1 d-flex align-items-center gap-2 flex-wrap">
                <span className="small text-muted fw-semibold">Quick Date:</span>
                <button
                  type="button"
                  className={`btn btn-sm py-0 px-2 ${!fromDate && !toDate ? "btn-primary" : "btn-outline-secondary"
                    }`}
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                    setCurrentPage(1);
                  }}
                >
                  All (Clear)
                </button>
                <button
                  type="button"
                  className={`btn btn-sm py-0 px-2 ${fromDate === getTodayDate() && toDate === getTodayDate()
                      ? "btn-primary"
                      : "btn-outline-secondary"
                    }`}
                  onClick={() => {
                    const today = getTodayDate();
                    setFromDate(today);
                    setToDate(today);
                    setCurrentPage(1);
                  }}
                >
                  Today
                </button>
                <button
                  type="button"
                  className={`btn btn-sm py-0 px-2 ${fromDate === getYesterdayDate() && toDate === getYesterdayDate()
                      ? "btn-primary"
                      : "btn-outline-secondary"
                    }`}
                  onClick={() => {
                    const yesterday = getYesterdayDate();
                    setFromDate(yesterday);
                    setToDate(yesterday);
                    setCurrentPage(1);
                  }}
                >
                  Yesterday
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Navigation Tabs */}
        <ul className="nav nav-pills mb-3 gap-2">
          <li className="nav-item">
            <button
              type="button"
              className={`nav-link ${activeTab === "summary" ? "active" : ""}`}
              onClick={() => setActiveTab("summary")}
            >
              <i className="bi bi-people-fill me-2"></i>
              Daily Staff Summary (Follow-Ups vs Recordings)
            </button>
          </li>
          <li className="nav-item">
            <button
              type="button"
              className={`nav-link ${activeTab === "recordings" ? "active" : ""}`}
              onClick={() => setActiveTab("recordings")}
            >
              <i className="bi bi-soundwave me-2"></i>
              All Uploaded Recordings
            </button>
          </li>
        </ul>

        {/* Tab 1: Daily Staff Audit Table */}
        {activeTab === "summary" && (
          <div className="card border-0 shadow-sm">
            <div className="card-body p-0">
              {isLoadingSummary ? (
                <div className="text-center py-5 csd-loading-block">
                  <CustomLoader variant="inline" />
                  <p className="text-muted small mt-2 mb-0">Loading staff audit summary...</p>
                </div>
              ) : summaryRows.length === 0 ? (
                <div className="text-center py-5 text-muted">
                  No Sales Manager, Sales Executive or Backoffice records found for the selected filters.
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th className="text-center ui-head-cell-w-56">No</th>
                        <th>Action</th>
                        <th>Date</th>
                        <th>Staff Member</th>
                        <th>Role</th>
                        <th className="text-center">Call Follow-Ups</th>
                        <th className="text-center">Recordings Uploaded</th>
                        <th>Compliance Status</th>
                        <th>Review Breakdown</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summaryRows
                        .slice((summaryPage - 1) * summaryPerPage, summaryPage * summaryPerPage)
                        .map((row, idx) => (
                          <tr key={`${row.user_id}_${row.date || "none"}`}>
                            <td className="text-center fw-semibold text-muted">
                              {(summaryPage - 1) * summaryPerPage + idx + 1}
                            </td>
                            <td className="text-nowrap">
                              <button
                                type="button"
                                className="btn btn-sm btn-primary text-nowrap"
                                onClick={() => handleOpenStaffDetail(row)}
                              >
                                <i className="bi bi-headphones me-1"></i>
                                View &amp; Listen ({row.recordings_uploaded})
                              </button>
                            </td>
                            <td className="small text-nowrap fw-semibold">
                              {row.date ? (
                                <>
                                  <i className="bi bi-calendar3 text-primary me-1"></i>
                                  {row.date}
                                </>
                              ) : (
                                <span className="text-muted">-</span>
                              )}
                            </td>
                            <td>
                              <div className="fw-semibold">{row.name}</div>
                              <div className="small text-muted">{row.phone || row.email}</div>
                            </td>
                            <td>
                              <span className={`badge ${getRoleBadgeClass(row.role)}`}>
                                {row.role}
                              </span>
                            </td>
                            <td className="text-center">
                              <span className="fw-bold fs-6">{row.call_follow_ups}</span>
                              {row.total_follow_ups !== row.call_follow_ups && (
                                <div className="small text-muted">({row.total_follow_ups} total)</div>
                              )}
                            </td>
                            <td className="text-center">
                              <span className="fw-bold fs-6 text-primary">{row.recordings_uploaded}</span>
                            </td>
                            <td>{getComplianceBadge(row)}</td>
                            <td>
                              <div className="d-flex gap-1 flex-wrap">
                                {row.verified_count > 0 && (
                                  <span className="badge bg-success-subtle text-success">{row.verified_count} Verified</span>
                                )}
                                {row.pending_count > 0 && (
                                  <span className="badge bg-warning-subtle text-warning">{row.pending_count} Pending</span>
                                )}
                                {row.flagged_count > 0 && (
                                  <span className="badge bg-danger-subtle text-danger">{row.flagged_count} Flagged</span>
                                )}
                                {row.recordings_uploaded === 0 && (
                                  <span className="small text-muted">-</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <Pagination
              currentPage={summaryPage}
              lastPage={Math.max(1, Math.ceil(summaryRows.length / summaryPerPage))}
              total={summaryRows.length}
              perPage={summaryPerPage}
              itemName="records"
              onPageChange={(p) => setSummaryPage(p)}
              onPerPageChange={(n) => {
                setSummaryPerPage(n);
                setSummaryPage(1);
              }}
            />
          </div>
        )}

        {/* Tab 2: All Uploaded Recordings */}
        {activeTab === "recordings" && (
          <div className="card border-0 shadow-sm">
            <div className="card-body p-0">
              {isLoadingRecordings ? (
                <div className="text-center py-5 csd-loading-block">
                  <CustomLoader variant="inline" />
                  <p className="text-muted small mt-2 mb-0">Loading uploaded recordings...</p>
                </div>
              ) : recordings.length === 0 ? (
                <div className="text-center py-5 text-muted">
                  No call recordings found for the selected filters.
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th className="text-center ui-head-cell-w-56">No</th>
                        <th>Staff</th>
                        <th>Recording File</th>
                        <th>Date</th>
                        <th>Audio Player</th>
                        <th>Status</th>
                        <th className="text-end">Audit Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recordings.map((rec, idx) => (
                        <tr key={rec.id}>
                          <td className="text-center fw-semibold text-muted">
                            {(currentPage - 1) * perPage + idx + 1}
                          </td>
                          <td>
                            <div className="fw-semibold">{rec.user?.name || "Unknown"}</div>
                            <span className={`badge ${getRoleBadgeClass(rec.user?.role)} ui-text-fs-11-3`}>
                              {rec.user?.role || "-"}
                            </span>
                          </td>
                          <td>
                            <div className="fw-semibold text-truncate ui-box-maxw-220" title={rec.original_name}>
                              {rec.original_name}
                            </div>
                            <div className="small text-muted">
                              {formatBytes(rec.file_size)}
                              {rec.phone_number ? ` • ${rec.phone_number}` : ""}
                            </div>
                            {rec.notes && (
                              <div className="small text-muted text-truncate ui-box-maxw-220" title={rec.notes}>
                                Note: {rec.notes}
                              </div>
                            )}
                          </td>
                          <td className="small text-nowrap">{rec.recording_date}</td>
                          <td>
                            <CallRecordingAudioPlayer recordingId={rec.id} fileName={rec.original_name} />
                          </td>
                          <td>
                            {getReviewBadge(rec.review_status)}
                            {rec.review_remark && (
                              <div className="small text-muted mt-1">{rec.review_remark}</div>
                            )}
                          </td>
                          <td className="text-end text-nowrap">
                            <div className="btn-group btn-group-sm">
                              <button
                                type="button"
                                className="btn btn-outline-success"
                                title="Verify Recording"
                                onClick={() => run(`review-${rec.id}`, () => handleQuickReview(rec, "verified"))}
                                disabled={isPending(`review-${rec.id}`) || rec.review_status === "verified"}
                              >
                                {isPending(`review-${rec.id}`) ? <CustomLoader variant="inline" /> : <i className="bi bi-check-lg"></i>}
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline-danger"
                                title="Flag Recording with Remark"
                                onClick={() => {
                                  setReviewTarget({ recording: rec, nextStatus: "flagged" });
                                  setReviewRemark(rec.review_remark || "");
                                }}
                              >
                                <i className="bi bi-flag-fill"></i>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <Pagination
              currentPage={pagination.current_page || 1}
              lastPage={pagination.last_page || 1}
              total={pagination.total || 0}
              perPage={perPage}
              itemName="recordings"
              onPageChange={(p) => setCurrentPage(p)}
              onPerPageChange={(n) => {
                setPerPage(n);
                setCurrentPage(1);
              }}
            />
          </div>
        )}
      </div>

      {/* Staff Detail Modal: Follow-Ups vs Uploaded Recordings */}
      {detailModalOpen && (
        <div
          className="modal fade show d-block ui-box-bg-11"
          tabIndex="-1"
        >
          <div className="modal-dialog modal-xl modal-dialog-scrollable">
            <div className="modal-content">
              <div className="modal-header">
                <div>
                  <h5 className="modal-title fw-bold mb-0">
                    {staffDetail.staff?.name || "Staff"} — Call Audit
                  </h5>
                  <small className="text-white">
                    {staffDetail.staff?.role} •{" "}
                    {staffDetail.date
                      ? staffDetail.date
                      : !fromDate && !toDate
                        ? "All Dates"
                        : fromDate === toDate
                          ? fromDate
                          : `${fromDate || "..."} to ${toDate || "..."}`}
                  </small>
                </div>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setDetailModalOpen(false)}
                ></button>
              </div>

              <div className="modal-body">
                {detailLoading ? (
                  <div className="text-center py-5 csd-loading-block">
                    <CustomLoader variant="inline" />
                    <p className="text-muted small mt-2 mb-0">Loading follow-ups and recordings...</p>
                  </div>
                ) : (
                  <div className="d-flex flex-column gap-3">
                    {/* Follow-Ups with their directly linked Call Recordings */}
                    <div className="border rounded-3 p-3">
                      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                        <h6 className="fw-bold mb-0">
                          <i className="bi bi-telephone-outbound-fill text-primary me-2"></i>
                          Follow-Ups &amp; Linked Recordings
                        </h6>
                        <div className="d-flex gap-2">
                          <span className="badge bg-primary">{staffDetail.follow_ups.length} Follow-Ups</span>
                          <span className="badge bg-success">{staffDetail.recordings.length} Recordings</span>
                        </div>
                      </div>
                      {staffDetail.follow_ups.length === 0 ? (
                        <p className="text-muted small mb-0">No follow-ups logged in this period.</p>
                      ) : (
                        <div className="d-flex flex-column gap-3">
                          {staffDetail.follow_ups.map((fu) => {
                            const linkedRecs = staffDetail.recordings.filter(
                              (r) => r.follow_up_id && String(r.follow_up_id) === String(fu.id)
                            );
                            const isSystemEvent = isSystemFollowUpType(fu.type);
                            const requiresRecording = !isSystemEvent && isRecordingEligibleStatus(fu.status);
                            return (
                              <div key={fu.id} className="border rounded-3 p-3 bg-light-subtle">
                                <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap">
                                  <div>
                                    <div className="fw-bold small text-dark">
                                      {fu.lead?.name || "Unknown Lead"}{" "}
                                      <span className="text-muted fw-normal">({fu.lead?.phone || "-"})</span>
                                    </div>
                                    <div className="text-muted ui-box-fs-12-2">
                                      Follow-Up: {fu.follow_up_date}
                                      {fu.follow_up_time ? ` • ${fu.follow_up_time}` : ""}
                                      {fu.lead?.model_variant ? ` • ${fu.lead.model_variant}` : ""}
                                    </div>
                                  </div>
                                  <div className="d-flex align-items-center gap-1 flex-wrap">
                                    {isSystemEvent && (
                                      <span className="badge bg-secondary-subtle text-secondary border ui-text-fs-11">
                                        System Auto
                                      </span>
                                    )}
                                    <span className="badge bg-light text-dark border ui-text-fs-11-3">
                                      {fu.status}
                                    </span>
                                  </div>
                                </div>
                                {fu.notes && <div className="small text-muted mt-1">{fu.notes}</div>}

                                <div className="mt-2 pt-2 border-top">
                                  {linkedRecs.length === 0 ? (
                                    requiresRecording ? (
                                      <span className="badge bg-danger-subtle text-danger border border-danger-subtle ui-text-fs-11">
                                        <i className="bi bi-mic-mute me-1"></i>
                                        Recording Missing — No recording uploaded for this follow-up
                                      </span>
                                    ) : (
                                      <span className="badge bg-secondary-subtle text-secondary border ui-text-fs-11">
                                        <i className="bi bi-slash-circle me-1"></i>
                                        Recording Not Required (No recording upload for this status)
                                      </span>
                                    )
                                  ) : (
                                    <div className="d-flex flex-column gap-2">
                                      {linkedRecs.map((rec) => (
                                        <div key={rec.id} className="bg-white border rounded-3 p-2 px-3">
                                          <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap mb-2">
                                            <div>
                                              <div className="fw-semibold small text-success">
                                                <i className="bi bi-mic-fill me-1"></i>
                                                {rec.original_name}
                                              </div>
                                              <div className="text-muted ui-box-fs-12">
                                                {rec.recording_date} • {formatBytes(rec.file_size)}
                                              </div>
                                            </div>
                                            <div>{getReviewBadge(rec.review_status)}</div>
                                          </div>
                                          {rec.review_remark && (
                                            <div className="small text-danger mb-2">Remark: {rec.review_remark}</div>
                                          )}
                                          <div className="d-flex justify-content-between align-items-center gap-2 flex-wrap">
                                            <CallRecordingAudioPlayer recordingId={rec.id} fileName={rec.original_name} />
                                            <div className="btn-group btn-group-sm">
                                              <button
                                                type="button"
                                                className="btn btn-outline-success"
                                                onClick={() => run(`review-${rec.id}`, () => handleQuickReview(rec, "verified"))}
                                                disabled={isPending(`review-${rec.id}`) || rec.review_status === "verified"}
                                              >
                                                {isPending(`review-${rec.id}`) ? <CustomLoader variant="inline" className="me-1" /> : <i className="bi bi-check-lg me-1"></i>}Verify
                                              </button>
                                              <button
                                                type="button"
                                                className="btn btn-outline-danger"
                                                onClick={() => {
                                                  setReviewTarget({ recording: rec, nextStatus: "flagged" });
                                                  setReviewRemark(rec.review_remark || "");
                                                }}
                                              >
                                                <i className="bi bi-flag-fill me-1"></i>Flag
                                              </button>
                                            </div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Any legacy / unlinked recordings without a matching follow-up */}
                    {(() => {
                      const fuIds = new Set(staffDetail.follow_ups.map((f) => String(f.id)));
                      const unlinked = staffDetail.recordings.filter(
                        (r) => !r.follow_up_id || !fuIds.has(String(r.follow_up_id))
                      );
                      if (unlinked.length === 0) return null;
                      return (
                        <div className="border rounded-3 p-3">
                          <div className="d-flex justify-content-between align-items-center mb-2">
                            <h6 className="fw-bold mb-0 small text-muted">
                              <i className="bi bi-mic me-2"></i>
                              Other / Unlinked Recordings
                            </h6>
                            <span className="badge bg-secondary">{unlinked.length}</span>
                          </div>
                          <div className="d-flex flex-column gap-2">
                            {unlinked.map((rec) => (
                              <div key={rec.id} className="border rounded-3 p-2 px-3">
                                <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap mb-2">
                                  <div>
                                    <div className="fw-semibold small">{rec.original_name}</div>
                                    <div className="text-muted ui-box-fs-12">
                                      {rec.lead?.name ? `${rec.lead.name} • ` : ""}
                                      {rec.recording_date} • {formatBytes(rec.file_size)}
                                      {rec.phone_number ? ` • ${rec.phone_number}` : ""}
                                    </div>
                                  </div>
                                  <div>{getReviewBadge(rec.review_status)}</div>
                                </div>
                                {rec.notes && <div className="small text-muted mb-2">Note: {rec.notes}</div>}
                                <div className="d-flex justify-content-between align-items-center gap-2 flex-wrap">
                                  <CallRecordingAudioPlayer recordingId={rec.id} fileName={rec.original_name} />
                                  <div className="btn-group btn-group-sm">
                                    <button
                                      type="button"
                                      className="btn btn-outline-success"
                                      onClick={() => run(`review-${rec.id}`, () => handleQuickReview(rec, "verified"))}
                                      disabled={isPending(`review-${rec.id}`) || rec.review_status === "verified"}
                                    >
                                      {isPending(`review-${rec.id}`) ? <CustomLoader variant="inline" className="me-1" /> : <i className="bi bi-check-lg me-1"></i>}Verify
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-outline-danger"
                                      onClick={() => {
                                        setReviewTarget({ recording: rec, nextStatus: "flagged" });
                                        setReviewRemark(rec.review_remark || "");
                                      }}
                                    >
                                      <i className="bi bi-flag-fill me-1"></i>Flag
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setDetailModalOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Flag / Remark Modal */}
      {reviewTarget && (
        <div
          className="modal fade show d-block admin-call-recordings-audit-box-2"
          tabIndex="-1"
        >
          <div className="modal-dialog modal-dialog-centered">
            <form className="modal-content" onSubmit={submitReviewModal}>
              <div className="modal-header">
                <h5 className="modal-title fw-bold">Flag Call Recording</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setReviewTarget(null)}
                ></button>
              </div>
              <div className="modal-body">
                <p className="small text-muted mb-2">
                  File: <strong>{reviewTarget.recording?.original_name}</strong>
                </p>
                <label className="form-label small fw-semibold">Reason / Remark</label>
                <textarea
                  className="form-control"
                  rows="3"
                  placeholder="e.g., Audio is blank, wrong call, or incomplete conversation..."
                  value={reviewRemark}
                  onChange={(e) => setReviewRemark(e.target.value)}
                  required
                ></textarea>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setReviewTarget(null)}
                  disabled={isSubmittingReview}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-danger" disabled={isSubmittingReview}>
                  {isSubmittingReview && <CustomLoader variant="inline" className="me-1" />}{isSubmittingReview ? "Saving..." : "Flag Recording"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Recordings Older Than 1 Month Confirmation Modal */}
      {cleanupModalOpen && (
        <div
          className="modal fade show d-block admin-call-recordings-audit-box-3"
          tabIndex="-1"
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg">
              <div className="modal-header">
                <div>
                  <h5 className="modal-title fw-bold mb-0">
                    <i className="bi bi-exclamation-triangle-fill text-warning me-2"></i>
                    Delete Recordings Older Than 1 Month
                  </h5>
                  <small className="d-block ui-note-color">
                    Permanent cleanup of old audio files &amp; database records
                  </small>
                </div>
                {!cleanupDeleting && (
                  <button
                    type="button"
                    className="btn-close"
                    aria-label="Close"
                    onClick={() => setCleanupModalOpen(false)}
                  ></button>
                )}
              </div>

              <div className="modal-body">
                {cleanupLoadingPreview ? (
                  <div className="text-center py-4 csd-loading-block">
                    <CustomLoader variant="inline" />
                    <p className="text-muted small mt-2 mb-0">
                      Checking recordings older than 1 month...
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="alert alert-danger border-danger mb-3" role="alert">
                      <div className="fw-bold mb-1">
                        Cutoff Date: {cleanupInfo.cutoffDate || "-"}
                      </div>
                      <div className="small mb-0">
                        All call recording records and audio files dated strictly before{" "}
                        <strong>{cleanupInfo.cutoffDate}</strong> will be permanently deleted.
                        This action cannot be undone.
                      </div>
                    </div>

                    <div className="p-3 rounded border bg-light d-flex justify-content-between align-items-center">
                      <span className="small fw-semibold text-dark">
                        Matching recordings before {cleanupInfo.cutoffDate}:
                      </span>
                      <span
                        className={`badge fs-6 ${cleanupInfo.count > 0 ? "bg-danger" : "bg-secondary"
                          }`}
                      >
                        {cleanupInfo.count} Recording{cleanupInfo.count === 1 ? "" : "s"}
                      </span>
                    </div>

                    {cleanupInfo.count === 0 && (
                      <p className="small text-muted mt-3 mb-0">
                        No call recordings found before {cleanupInfo.cutoffDate}.
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setCleanupModalOpen(false)}
                  disabled={cleanupDeleting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleConfirmCleanup}
                  disabled={cleanupLoadingPreview || cleanupDeleting || cleanupInfo.count === 0}
                >
                  {cleanupDeleting ? (
                    <>
                      <CustomLoader variant="inline" className="me-2" />
                      Deleting...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-trash3 me-1"></i>
                      Delete {cleanupInfo.count} Recording{cleanupInfo.count === 1 ? "" : "s"}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
