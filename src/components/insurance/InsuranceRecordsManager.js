"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import insuranceApi, {
  calculateExpireDate,
  calculateReminderDate,
  calculateRenewalDates,
} from "@/services/insuranceApi";
import Pagination from "@/components/common/Pagination";
import insuranceCompanyApi from "@/services/insuranceCompanyApi";
import { formatIndianCurrency } from "@/utils/numberToWords";
import { logActivity } from "@/utils/activityLogger";
import { extractApiErrorMessage } from "@/utils/followUpOptions";

export default function InsuranceRecordsManager({ userRole = "Super Admin" }) {
  const { showToast } = useToast();

  // State: Records & Pagination
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
    from: 0,
    to: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  // Filter States
  const [recordView, setRecordView] = useState("active"); // "active" | "trash"
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [perPage, setPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  // Modals & Action States
  const [showEditModal, setShowEditModal] = useState(false);
  const [showRenewModal, setShowRenewModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [trashTarget, setTrashTarget] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [forceDeleteTarget, setForceDeleteTarget] = useState(null);
  const [isProcessingTrash, setIsProcessingTrash] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeActionMenuId, setActiveActionMenuId] = useState(null);
  const [companyList, setCompanyList] = useState([]);

  useEffect(() => {
    insuranceCompanyApi.getActiveCompanies().then((res) => {
      if (Array.isArray(res)) setCompanyList(res);
    });
  }, []);

  // Edit Form State
  const [editForm, setEditForm] = useState({
    id: "",
    customer_name: "",
    customer_phone: "",
    customer_email: "",
    customer_city: "",
    model_variant: "",
    vehicle_number: "",
    insurance_company: "",
    policy_number: "",
    insurance_type: "Comprehensive",
    policy_start_date: "",
    policy_expiry_date: "",
    premium_amount: "",
    reminder_days_before: 15,
    reminder_date: "",
    renewal_status: "Pending",
    notes: "",
  });

  const getTodayDate = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  // Renew Form State
  const [renewForm, setRenewForm] = useState({
    id: "",
    customer_name: "",
    vehicle_number: "",
    insurance_company: "",
    policy_number: "",
    insurance_type: "Comprehensive",
    policy_start_date: "",
    policy_expiry_date: "",
    premium_amount: "",
    reminder_days_before: 15,
    reminder_date: "",
    notes: "",
  });

  // Fetch Insurance Records from Dedicated API (GET /api/insurance-records)
  const fetchRecords = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const params = {
        page: currentPage,
        per_page: perPage,
        view: recordView,
      };
      if (recordView === "trash") {
        params.trash = 1;
      }

      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (statusFilter && statusFilter !== "all") params.status = statusFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await insuranceApi.getInsuranceRecords(params);
      if (res && res.status) {
        setRecords(Array.isArray(res.data) ? res.data : []);
        if (res.pagination) {
          setPagination({
            current_page: res.pagination.current_page || 1,
            last_page: res.pagination.last_page || 1,
            per_page: res.pagination.per_page || perPage,
            total: res.pagination.total || 0,
            from: res.pagination.from || 0,
            to: res.pagination.to || 0,
          });
        }
      } else {
        setRecords([]);
        if (res && !res.status) {
          setErrorMessage(res.message || "Failed to load insurance records");
        }
      }
    } catch (err) {
      console.error("Failed to fetch insurance records:", err);
      setErrorMessage(
        err.response?.data?.message ||
        err.message ||
        "Failed to load insurance records from database"
      );
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, perPage, searchTerm, statusFilter, fromDate, toDate, recordView]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  useEffect(() => {
    const handleInsurancesUpdated = () => fetchRecords();
    window.addEventListener("csd_insurances_updated", handleInsurancesUpdated);
    return () => window.removeEventListener("csd_insurances_updated", handleInsurancesUpdated);
  }, [fetchRecords]);

  useEffect(() => {
    const handleOutsideClick = () => setActiveActionMenuId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);

  // Compute KPI Counts
  const stats = useMemo(() => {
    const total = pagination.total || records.length;
    let active = 0;
    let expiringSoon = 0;
    let expired = 0;
    let renewed = 0;

    records.forEach((r) => {
      const s = String(r.status || "").toLowerCase();
      if (s === "renewed" || String(r.renewal_status || "").toLowerCase() === "renewed") {
        renewed++;
      } else if (s === "expired") {
        expired++;
      } else if (s === "expiring_soon") {
        expiringSoon++;
      } else {
        active++;
      }
    });

    return { total, active, expiringSoon, expired, renewed };
  }, [records, pagination.total]);

  // Open Edit Modal
  const handleOpenEdit = (record) => {
    setSelectedRecord(record);
    const startDate = record.policy_start_date || "";
    const expiryDate = record.policy_expiry_date || "";
    const reminderDays = record.reminder_days_before || "";
    const reminderDate = record.reminder_date || "";

    setEditForm({
      id: record.id,
      customer_name: record.customer_name || "",
      customer_phone: record.customer_phone || record.customer_number || "",
      customer_email: record.customer_email || "",
      customer_city: record.customer_city || "",
      model_variant: record.model_variant || record.vehicle_name || "",
      vehicle_number: record.vehicle_number || record.registration_number || "",
      insurance_company: record.insurance_company || "",
      policy_number: record.policy_number || "",
      insurance_type: record.insurance_type || "",
      policy_start_date: startDate,
      policy_expiry_date: expiryDate,
      premium_amount: record.premium_amount || "",
      reminder_days_before: reminderDays,
      reminder_date: reminderDate,
      renewal_status: record.renewal_status || (record.status === "renewed" ? "Renewed" : "Pending"),
      notes: record.notes || "",
    });
    setShowEditModal(true);
  };

  // Submit Edit Form (PUT /api/insurances/{id})
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editForm.id) return;

    if (editForm.policy_start_date && editForm.policy_expiry_date) {
      if (editForm.policy_expiry_date < editForm.policy_start_date) {
        showToast("Policy Expiry Date cannot be earlier than Policy Start Date.", "warning");
        return;
      }
    }

    if (editForm.policy_start_date && editForm.reminder_date) {
      if (editForm.reminder_date < editForm.policy_start_date) {
        showToast("Calculated Reminder Date cannot be earlier than Policy Start Date.", "warning");
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const payload = {
        vehicle_number: editForm.vehicle_number,
        registration_number: editForm.vehicle_number,
        insurance_company: editForm.insurance_company,
        policy_number: editForm.policy_number,
        insurance_type: editForm.insurance_type,
        policy_start_date: editForm.policy_start_date,
        policy_expiry_date: editForm.policy_expiry_date,
        premium_amount: editForm.premium_amount ? Number(editForm.premium_amount) : 0,
        reminder_days_before: Number(editForm.reminder_days_before || 15),
        reminder_date: editForm.reminder_date,
        renewal_status: editForm.renewal_status,
        notes: editForm.notes,
      };

      const res = await insuranceApi.updateInsurance(editForm.id, payload);
      if (res && res.status) {
        showToast(res.message || "Insurance record updated successfully!", "success");
        setShowEditModal(false);
        fetchRecords();
      } else {
        showToast(res?.message || "Failed to update record", "error");
      }
    } catch (err) {
      console.error("Update error:", err);
      showToast(extractApiErrorMessage(err, "Failed to update record"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Renew Modal
  const handleOpenRenew = (record) => {
    setSelectedRecord(record);
    const currExp = record.policy_expiry_date || record.insurance_expire_date || "";
    const calc = calculateRenewalDates(currExp);

    setRenewForm({
      id: record.id,
      customer_name: record.customer_name || "",
      vehicle_number: record.vehicle_number || record.registration_number || "",
      insurance_company: "",
      policy_number: record.policy_number ? `${record.policy_number}-RNW` : "",
      insurance_type: record.insurance_type || "Comprehensive",
      policy_start_date: currExp || new Date().toISOString().split("T")[0],
      policy_expiry_date: calc.newExpireDate,
      premium_amount: record.premium_amount || "",
      reminder_days_before: record.reminder_days_before || 15,
      reminder_date: calc.newReminderDate,
      notes: `Renewed on ${new Date().toLocaleDateString("en-IN")}`,
    });
    setShowRenewModal(true);
  };

  // Submit Renewal
  const handleSaveRenew = async (e) => {
    e.preventDefault();
    if (!renewForm.id) return;
    if (!renewForm.insurance_company) {
      showToast("Please select Insurance Provider.", "warning");
      return;
    }
    setIsSubmitting(true);
    try {
      const payload = {
        insurance_company: renewForm.insurance_company,
        policy_number: renewForm.policy_number,
        insurance_type: renewForm.insurance_type,
        policy_start_date: renewForm.policy_start_date,
        policy_expiry_date: renewForm.policy_expiry_date,
        next_insurance_date: renewForm.policy_expiry_date,
        premium_amount: renewForm.premium_amount ? Number(renewForm.premium_amount) : 0,
        reminder_days_before: Number(renewForm.reminder_days_before || 15),
        reminder_date: renewForm.reminder_date,
        renewal_status: "Renewed",
        notes: renewForm.notes,
      };

      const res = await insuranceApi.renewInsurance(renewForm.id, payload);
      if (res && res.status) {
        showToast(res.message || "Insurance policy renewed successfully!", "success");
        setShowRenewModal(false);
        fetchRecords();
      } else {
        showToast(res?.message || "Failed to renew policy", "error");
      }
    } catch (err) {
      console.error("Renewal error:", err);
      showToast(extractApiErrorMessage(err, "Failed to renew policy"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open View Modal
  const handleOpenView = (record) => {
    setSelectedRecord(record);
    setShowViewModal(true);
  };

  // Trash / Restore / Permanent Delete Handlers
  const handleConfirmMoveToTrash = async () => {
    if (!trashTarget) return;
    setIsProcessingTrash(true);
    try {
      const res = await insuranceApi.deleteInsurance(trashTarget.id);
      if (res?.status) {
        showToast(res.message || "Insurance record moved to Trash.", "success");
        setTrashTarget(null);
        fetchRecords();
      } else {
        showToast(res?.message || "Failed to move insurance record to Trash.", "error");
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to move insurance record to Trash."), "error");
    } finally {
      setIsProcessingTrash(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setIsProcessingTrash(true);
    try {
      const res = await insuranceApi.restoreInsurance(restoreTarget.id);
      if (res?.status) {
        showToast(res.message || "Insurance record restored successfully.", "success");
        setRestoreTarget(null);
        fetchRecords();
      } else {
        showToast(res?.message || "Failed to restore insurance record.", "error");
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to restore insurance record."), "error");
    } finally {
      setIsProcessingTrash(false);
    }
  };

  const handleConfirmForceDelete = async () => {
    if (!forceDeleteTarget) return;
    setIsProcessingTrash(true);
    try {
      const res = await insuranceApi.forceDeleteInsurance(forceDeleteTarget.id);
      if (res?.status) {
        showToast(res.message || "Insurance record permanently deleted.", "success");
        setForceDeleteTarget(null);
        fetchRecords();
      } else {
        showToast(res?.message || "Failed to permanently delete insurance record.", "error");
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to permanently delete insurance record."), "error");
    } finally {
      setIsProcessingTrash(false);
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (records.length === 0) {
      showToast("No records to export", "info");
      return;
    }
    const headers = [
      "ID",
      "Customer Name",
      "Phone",
      "Email",
      "City",
      "Vehicle Model",
      "Vehicle Number",
      "Insurance Company",
      "Policy Number",
      "Insurance Type",
      "Policy Start Date",
      "Policy Expiry Date",
      "Premium Amount",
      "Reminder Date",
      "Status",
    ];

    const rows = records.map((r) => [
      r.id,
      `"${r.customer_name || ""}"`,
      `"${r.customer_phone || ""}"`,
      `"${r.customer_email || ""}"`,
      `"${r.customer_city || ""}"`,
      `"${r.model_variant || ""}"`,
      `"${r.vehicle_number || r.registration_number || ""}"`,
      `"${r.insurance_company || ""}"`,
      `"${r.policy_number || ""}"`,
      `"${r.insurance_type || ""}"`,
      r.policy_start_date || r.delivery_date || "",
      r.policy_expiry_date || r.insurance_expire_date || "",
      r.premium_amount || 0,
      r.reminder_date || "",
      r.renewal_status || r.status || "",
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Insurance_Records_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("CSV file exported successfully", "success");

    // Log export in Activity Logs
    logActivity("Insurance", "export", {
      count: records.length,
      format: "CSV",
    });
  };

  // Status Badge Helper
  const renderStatusBadge = (record) => {
    const s = String(record.status || "").toLowerCase();
    const renewalStatus = String(record.renewal_status || "").toLowerCase();

    if (renewalStatus === "renewed" || s === "renewed") {
      return (
        <span className="badge bg-success text-white px-2 py-1">
          <i className="bi bi-check-circle-fill me-1"></i>Renewed
        </span>
      );
    }
    if (s === "expired" || renewalStatus === "expired") {
      return (
        <span className="badge bg-danger text-white px-2 py-1">
          <i className="bi bi-x-circle-fill me-1"></i>Expired
        </span>
      );
    }
    if (s === "expiring_soon") {
      return (
        <span className="badge bg-warning text-dark px-2 py-1">
          <i className="bi bi-clock-history me-1"></i>Expiring Soon
        </span>
      );
    }
    return (
      <span className="badge bg-primary text-white px-2 py-1">
        <i className="bi bi-shield-check me-1"></i>Active
      </span>
    );
  };

  return (
    <AdminLayout>
      <div className="container-fluid p-3 p-md-4">
        {/* Page Header */}
        <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-4 gap-3">
          <div>
            <div className="d-flex align-items-center gap-2">
              <h1 className="h4 fw-bold text-dark mb-0">
                {recordView === "trash" ? (
                  <span className="text-danger d-inline-flex align-items-center gap-2">
                    <i className="bi bi-trash3-fill"></i>
                    Trashed Insurance Archive
                  </span>
                ) : (
                  "Insurance Records"
                )}
              </h1>
              <span
                className={`badge rounded-pill px-3 py-1 border ${
                  recordView === "trash"
                    ? "bg-danger-subtle text-danger border-danger-subtle"
                    : "bg-primary-subtle text-primary border-primary-subtle"
                }`}
              >
                {pagination.total} Total Records
              </span>
            </div>

          </div>

          <div className="d-flex align-items-center gap-2 flex-wrap">
            <button
              type="button"
              className={`btn btn-sm d-inline-flex align-items-center gap-1 shadow-sm ${
                recordView === "trash" ? "btn-danger text-white" : "btn-outline-danger"
              }`}
              onClick={() => {
                setRecordView((prev) => (prev === "trash" ? "active" : "trash"));
                setCurrentPage(1);
                setActiveActionMenuId(null);
              }}
              title={recordView === "trash" ? "Back to Active Insurance Records" : "View Deleted Insurance Archive"}
            >
              <i className={`bi ${recordView === "trash" ? "bi-arrow-left" : "bi-trash"}`}></i>
              <span>{recordView === "trash" ? "Active Records" : "Trash"}</span>
            </button>
            {recordView !== "trash" && (
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1 shadow-sm"
                onClick={handleExportCSV}
                disabled={isLoading || records.length === 0}
              >
                <i className="bi bi-download"></i>
                <span>Export CSV</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1 shadow-sm fw-semibold"
              onClick={() => fetchRecords()}
              disabled={isLoading}
            >
              <i className={`bi bi-arrow-clockwise ${isLoading ? "spin" : ""}`}></i>
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Stats Row */}
        {/* <div className="row g-3 mb-4">


          <div className="col-6 col-md-3">
            <div className="card border-0 shadow-sm rounded-3 bg-white p-3 border-start border-success border-4">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <div className="text-muted small fw-medium">Active Policies</div>
                  <div className="h4 fw-bold text-success mb-0 mt-1">{stats.active}</div>
                </div>
                <div className="bg-success-subtle text-success p-2 rounded-circle">
                  <i className="bi bi-shield-check fs-5"></i>
                </div>
              </div>
            </div>
          </div>

          <div className="col-6 col-md-3">
            <div className="card border-0 shadow-sm rounded-3 bg-white p-3 border-start border-warning border-4">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <div className="text-muted small fw-medium">Expiring Soon</div>
                  <div className="h4 fw-bold text-warning mb-0 mt-1">{stats.expiringSoon}</div>
                </div>
                <div className="bg-warning-subtle text-warning p-2 rounded-circle">
                  <i className="bi bi-bell fs-5"></i>
                </div>
              </div>
            </div>
          </div>

          <div className="col-6 col-md-3">
            <div className="card border-0 shadow-sm rounded-3 bg-white p-3 border-start border-danger border-4">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <div className="text-muted small fw-medium">Expired Policies</div>
                  <div className="h4 fw-bold text-danger mb-0 mt-1">{stats.expired}</div>
                </div>
                <div className="bg-danger-subtle text-danger p-2 rounded-circle">
                  <i className="bi bi-exclamation-triangle fs-5"></i>
                </div>
              </div>
            </div>
          </div>
        </div> */}

        {/* Filters Card */}
        <div className="card border-0 shadow-sm rounded-3 mb-4">
          <div className="card-body p-3">
            <div className="row g-2 align-items-center">
              {/* Search Bar */}
              <div className="col-12 col-md-4">
                <div className="input-group input-group-sm">
                  <span className="input-group-text bg-white border-end-0">
                    <i className="bi bi-search text-muted"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control border-start-0"
                    placeholder="Search by customer, phone, vehicle no, policy..."
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setCurrentPage(1);
                    }}
                  />
                  {searchTerm && (
                    <button
                      className="btn btn-outline-secondary"
                      type="button"
                      onClick={() => {
                        setSearchTerm("");
                        setCurrentPage(1);
                      }}
                    >
                      <i className="bi bi-x"></i>
                    </button>
                  )}
                </div>
              </div>

              {/* Status Filter */}
              <div className="col-6 col-md-2">
                <select
                  className="form-select form-select-sm"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="expiring_soon">Expiring Soon</option>
                  <option value="expired">Expired</option>
                  <option value="renewed">Renewed</option>
                </select>
              </div>

              {/* From Date */}
              <div className="col-6 col-md-2">
                <input
                  type="date"
                  className="form-control form-control-sm"
                  title="Filter From Date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>

              {/* To Date */}
              <div className="col-6 col-md-2">
                <input
                  type="date"
                  className="form-control form-control-sm"
                  title="Filter To Date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>

              {/* Reset Filters */}
              {(searchTerm || statusFilter !== "all" || fromDate || toDate) && (
                <div className="col-12 col-md-2">
                  <button
                    className="btn btn-outline-danger btn-sm w-100"
                    onClick={() => {
                      setSearchTerm("");
                      setStatusFilter("all");
                      setFromDate("");
                      setToDate("");
                      setCurrentPage(1);
                    }}
                    title="Reset All Filters"
                  >
                    <i className="bi bi-x-circle me-1"></i> Reset Filters
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div className="alert alert-danger d-flex align-items-center gap-2 mb-4" role="alert">
            <i className="bi bi-exclamation-octagon-fill fs-5"></i>
            <div>{errorMessage}</div>
          </div>
        )}

        {/* Records Table Card */}
        <div className="card border-0 shadow-sm rounded-3 overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0" style={{ minWidth: "1050px" }}>
              <thead className="table-light">
                <tr className="small text-uppercase text-muted fw-semibold">
                  <th style={{ width: "50px" }} className="text-center">No</th>
                  <th style={{ width: "70px" }} className="text-center">Actions</th>
                  <th>Customer Info</th>
                  <th>Vehicle Details</th>
                  <th>Insurance Details</th>
                  <th>Policy Period</th>
                  <th>Premium</th>
                  <th>Reminder Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan="9" className="text-center py-5">
                      <div className="spinner-border text-primary spinner-border-sm me-2" role="status"></div>
                      <span className="text-muted small">Loading insurance table records...</span>
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="text-center py-5">
                      <i className="bi bi-shield-x text-muted fs-1 d-block mb-2"></i>
                      <div className="fw-semibold text-dark">No Insurance Records Found</div>
                      <p className="text-muted small mb-0 mt-1">
                        There are no records in the <code>insurances</code> table matching your filters.
                      </p>
                    </td>
                  </tr>
                ) : (
                  records.map((r, index) => {
                    const vehicleNo = r.vehicle_number || r.registration_number;
                    const startDate = r.policy_start_date;
                    const expiryDate = r.policy_expiry_date;

                    return (
                      <tr key={r.id}>
                        {/* 0. No */}
                        <td className="text-center">
                          <span className="text-muted small fw-semibold">
                            {(currentPage - 1) * perPage + index + 1}
                          </span>
                        </td>

                        {/* 1. Actions 3-Dots Dropdown */}
                        <td className="text-center" onClick={(e) => e.stopPropagation()}>
                          <div className="dropdown position-relative d-inline-block">
                            <button
                              type="button"
                              className="btn btn-sm btn-light border rounded-circle shadow-none p-0 d-inline-flex align-items-center justify-content-center"
                              style={{ width: "32px", height: "32px", cursor: "pointer" }}
                              title="Actions"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveActionMenuId(activeActionMenuId === r.id ? null : r.id);
                              }}
                            >
                              <i className="bi bi-three-dots-vertical fs-6 text-dark"></i>
                            </button>

                              {activeActionMenuId === r.id && (
                              <div
                                className="dropdown-menu show shadow-lg border rounded-3 p-1 position-absolute start-0 text-start"
                                style={{
                                  minWidth: "175px",
                                  zIndex: 1050,
                                  top: "100%",
                                  backgroundColor: "#FFFFFF",
                                }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {recordView !== "trash" ? (
                                  <>
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 rounded-2 fw-semibold text-primary"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleOpenEdit(r);
                                      }}
                                    >
                                      <i className="bi bi-pencil-square"></i> Edit Record
                                    </button>
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 rounded-2 fw-semibold text-success"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleOpenRenew(r);
                                      }}
                                    >
                                      <i className="bi bi-arrow-repeat"></i> Renew Policy
                                    </button>
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 rounded-2 fw-semibold text-secondary"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleOpenView(r);
                                      }}
                                    >
                                      <i className="bi bi-eye"></i> View Details
                                    </button>
                                    <div className="dropdown-divider my-1"></div>
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 rounded-2 fw-semibold text-danger"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        setTrashTarget(r);
                                      }}
                                    >
                                      <i className="bi bi-trash"></i> Move to Trash
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 rounded-2 fw-semibold text-secondary"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleOpenView(r);
                                      }}
                                    >
                                      <i className="bi bi-eye"></i> View Details
                                    </button>
                                    <div className="dropdown-divider my-1"></div>
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 rounded-2 fw-semibold text-success"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        setRestoreTarget(r);
                                      }}
                                    >
                                      <i className="bi bi-arrow-counterclockwise"></i> Restore Record
                                    </button>
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 rounded-2 fw-semibold text-danger"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        setForceDeleteTarget(r);
                                      }}
                                    >
                                      <i className="bi bi-trash3-fill"></i> Delete Permanently
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Customer Info */}
                        <td>
                          {r.lead_id || r.customer_id || r.deal?.lead_id ? (
                            <Link
                              href={`/admin/leads/${r.lead_id || r.customer_id || r.deal?.lead_id}`}
                              className="customer-name-link fw-semibold text-decoration-none d-inline-flex align-items-center gap-1 hover-underline"
                              title="Click to view Lead Details"
                            >
                              <span>{r.customer_name || "N/A"}</span>
                              <i className="bi bi-box-arrow-up-right" style={{ fontSize: "0.7rem" }}></i>
                            </Link>
                          ) : (
                            <div className="fw-semibold text-dark">{r.customer_name || "N/A"}</div>
                          )}
                          <div className="text-muted small d-flex align-items-center gap-1">
                            <i className="bi bi-telephone"></i>
                            <span>{r.customer_phone || r.customer_number || "-"}</span>
                          </div>
                          {r.customer_city && (
                            <div className="text-muted extra-small" style={{ fontSize: "11px" }}>
                              <i className="bi bi-geo-alt"></i> {r.customer_city}
                            </div>
                          )}
                        </td>

                        {/* Vehicle Details */}
                        <td>
                          <div className="fw-semibold text-dark">{r.model_variant || r.vehicle_name || "Standard"}</div>
                          {vehicleNo ? (
                            <span className="badge bg-dark-subtle text-dark border px-2 py-0 mt-1">
                              {vehicleNo}
                            </span>
                          ) : (
                            <span className="badge bg-light text-muted border px-2 py-0 mt-1">
                              Pending Reg.
                            </span>
                          )}
                        </td>

                        {/* Insurance Details */}
                        <td>
                          {r.insurance_company ? (
                            <div className="fw-semibold text-primary">{r.insurance_company}</div>
                          ) : (
                            <div className="text-muted small fst-italic">No Company</div>
                          )}
                          <div className="text-muted small">
                            <code>{r.policy_number || "No Policy #"}</code>
                          </div>
                          {r.insurance_type ? (
                            <span className="badge bg-secondary-subtle text-secondary extra-small mt-1" style={{ fontSize: "10px" }}>
                              {r.insurance_type}
                            </span>
                          ) : null}
                        </td>

                        {/* Policy Period */}
                        <td>
                          <div className="small fw-semibold text-dark">
                            <i className="bi bi-calendar-event text-muted me-1"></i>
                            {expiryDate ? new Date(expiryDate).toLocaleDateString("en-IN") : "-"}
                          </div>
                          <div className="text-muted extra-small" style={{ fontSize: "11px" }}>
                            Start: {startDate ? new Date(startDate).toLocaleDateString("en-IN") : "-"}
                          </div>
                        </td>

                        {/* Premium */}
                        <td>
                          <div className="fw-bold text-dark">
                            ₹{formatIndianCurrency(Number(r.premium_amount || 0))}
                          </div>
                        </td>

                        {/* Reminder Date */}
                        <td>
                          <div className="small text-dark fw-medium">
                            {r.policy_expiry_date && r.reminder_date ? new Date(r.reminder_date).toLocaleDateString("en-IN") : "-"}
                          </div>
                          {r.policy_expiry_date && r.reminder_days_before ? (
                            <div className="text-muted extra-small" style={{ fontSize: "10px" }}>
                              {r.reminder_days_before} days before
                            </div>
                          ) : null}
                        </td>

                        {/* Status */}
                        <td>{renderStatusBadge(r)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {!isLoading && records.length > 0 && (
            <Pagination
              currentPage={currentPage}
              lastPage={pagination.last_page || 1}
              total={pagination.total || records.length}
              perPage={perPage}
              onPageChange={(page) => setCurrentPage(page)}
              onPerPageChange={(newPerPage) => {
                setPerPage(newPerPage);
                setCurrentPage(1);
              }}
              perPageOptions={[10, 20, 50, 100]}
              itemName="records"
            />
          )}
        </div>

        {/* ===================================================================
            EDIT MODAL (Update Insurance Record)
            =================================================================== */}
        {showEditModal && (
          <div
            className="modal fade show d-block"
            tabIndex="-1"
            style={{ backgroundColor: "rgba(0,0,0,0.55)", zIndex: 1050 }}
          >
            <div className="modal-dialog modal-lg modal-dialog-centered">
              <div className="modal-content shadow border-0 rounded-3">
                <form onSubmit={handleSaveEdit}>
                  <div className="modal-header bg-primary text-white py-3 px-4">
                    <h5 className="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
                      <i className="bi bi-pencil-square"></i>
                      <span>Edit Insurance Record #{editForm.id}</span>
                    </h5>
                    <button
                      type="button"
                      className="btn-close btn-close-white"
                      disabled={isSubmitting}
                      onClick={() => setShowEditModal(false)}
                    ></button>
                  </div>

                  <div className="modal-body p-4">
                    {/* Read-only Context */}
                    <div className="p-3 bg-light rounded-3 mb-3 border">
                      <div className="row g-2">
                        <div className="col-md-6">
                          <span className="text-muted small">Customer Name:</span>
                          <span className="fw-bold text-dark ms-2">{editForm.customer_name || "N/A"}</span>
                        </div>
                        <div className="col-md-6">
                          <span className="text-muted small">Vehicle Model:</span>
                          <span className="fw-bold text-dark ms-2">{editForm.model_variant || "Standard"}</span>
                        </div>
                      </div>
                    </div>

                    <div className="row g-3">
                      {/* Vehicle Registration Number */}
                      <div className="col-md-6">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Vehicle Registration Number
                        </label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="e.g. GJ-01-AB-1234"
                          value={editForm.vehicle_number}
                          onChange={(e) =>
                            setEditForm({ ...editForm, vehicle_number: e.target.value.toUpperCase() })
                          }
                        />
                      </div>

                      {/* Policy Number */}
                      <div className="col-md-6">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Policy Number
                        </label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="e.g. POL-2026-987654"
                          value={editForm.policy_number}
                          onChange={(e) =>
                            setEditForm({ ...editForm, policy_number: e.target.value })
                          }
                        />
                      </div>

                      {/* Insurance Company */}
                      <div className="col-md-6">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Insurance Company
                        </label>
                        <select
                          className="form-select form-select-sm"
                          value={editForm.insurance_company}
                          onChange={(e) =>
                            setEditForm({ ...editForm, insurance_company: e.target.value })
                          }
                        >
                          <option value="">Select Insurance Company</option>
                          {companyList.map((c) => (
                            <option key={c.id || c.name} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Insurance Type */}
                      <div className="col-md-6">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Insurance Type
                        </label>
                        <select
                          className="form-select form-select-sm"
                          value={editForm.insurance_type}
                          onChange={(e) =>
                            setEditForm({ ...editForm, insurance_type: e.target.value })
                          }
                        >
                          <option value="">-- Select Insurance Type (Optional) --</option>
                          <option value="Comprehensive">Comprehensive (1+3 Years)</option>
                          <option value="Third Party">Third Party</option>
                          <option value="Own Damage">Own Damage (OD)</option>
                          <option value="Zero Depreciation">Zero Depreciation</option>
                        </select>
                      </div>

                      {/* Policy Start Date */}
                      <div className="col-md-4">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Policy Start Date
                        </label>
                        <input
                          type="date"
                          className="form-control form-control-sm"
                          value={editForm.policy_start_date}
                          onChange={(e) => {
                            const newStart = e.target.value;
                            let newExp = editForm.policy_expiry_date;
                            let newRem = editForm.reminder_date;
                            if (newExp && newStart && newExp < newStart) {
                              newExp = "";
                              newRem = "";
                              showToast("Policy Expiry Date reset as it was earlier than new Start Date.", "info");
                            } else if (newRem && newStart && newRem < newStart) {
                              newRem = newStart;
                            }
                            setEditForm({
                              ...editForm,
                              policy_start_date: newStart,
                              policy_expiry_date: newExp,
                              reminder_date: newRem,
                            });
                          }}
                        />
                      </div>

                      {/* Policy Expiry Date */}
                      <div className="col-md-4">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Policy Expiry Date
                        </label>
                        <input
                          type="date"
                          className="form-control form-control-sm"
                          min={editForm.policy_start_date || undefined}
                          value={editForm.policy_expiry_date}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val && editForm.policy_start_date && val < editForm.policy_start_date) {
                              showToast("Policy Expiry Date cannot be earlier than Policy Start Date.", "warning");
                              return;
                            }
                            const rDays = Number(editForm.reminder_days_before || 15);
                            let newRem = editForm.reminder_date;
                            if (val) {
                              const remD = new Date(val);
                              remD.setDate(remD.getDate() - rDays);
                              newRem = remD.toISOString().split("T")[0];
                              if (editForm.policy_start_date && newRem < editForm.policy_start_date) {
                                newRem = editForm.policy_start_date;
                              }
                            }
                            setEditForm({
                              ...editForm,
                              policy_expiry_date: val,
                              reminder_date: newRem,
                            });
                          }}
                        />
                      </div>

                      {/* Premium Amount */}
                      <div className="col-md-4">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Premium Amount (₹)
                        </label>
                        <div className="input-group input-group-sm">
                          <span className="input-group-text bg-light">₹</span>
                          <input
                            type="number"
                            min="0"
                            className="form-control form-control-sm"
                            value={editForm.premium_amount}
                            onChange={(e) =>
                              setEditForm({ ...editForm, premium_amount: e.target.value })
                            }
                          />
                        </div>
                      </div>

                      {/* Reminder Interval */}
                      <div className="col-md-4">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Reminder Interval
                        </label>
                        <select
                          className="form-select form-select-sm"
                          value={editForm.reminder_days_before}
                          onChange={(e) => {
                            const rDays = e.target.value ? Number(e.target.value) : "";
                            let newRem = editForm.reminder_date;
                            if (editForm.policy_expiry_date && rDays) {
                              const remD = new Date(editForm.policy_expiry_date);
                              remD.setDate(remD.getDate() - rDays);
                              newRem = remD.toISOString().split("T")[0];
                              if (editForm.policy_start_date && newRem < editForm.policy_start_date) {
                                newRem = editForm.policy_start_date;
                              }
                            } else if (!rDays) {
                              newRem = "";
                            }
                            setEditForm({
                              ...editForm,
                              reminder_days_before: rDays,
                              reminder_date: newRem,
                            });
                          }}
                        >
                          <option value="">-- Select Reminder Interval (Optional) --</option>
                          <option value="15">15 Days Before</option>
                          <option value="30">30 Days Before</option>
                          <option value="45">45 Days Before</option>
                          <option value="60">60 Days Before</option>
                        </select>
                      </div>

                      {/* Reminder Date */}
                      <div className="col-md-4">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Calculated Reminder Date
                        </label>
                        <input
                          type="date"
                          className="form-control form-control-sm"
                          min={editForm.policy_start_date || undefined}
                          value={editForm.reminder_date}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val && editForm.policy_start_date && val < editForm.policy_start_date) {
                              showToast("Calculated Reminder Date cannot be earlier than Policy Start Date.", "warning");
                              return;
                            }
                            setEditForm({ ...editForm, reminder_date: val });
                          }}
                        />
                      </div>

                      {/* Renewal Status */}
                      <div className="col-md-4">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Status
                        </label>
                        <select
                          className="form-select form-select-sm"
                          value={editForm.renewal_status}
                          onChange={(e) =>
                            setEditForm({ ...editForm, renewal_status: e.target.value })
                          }
                        >
                          <option value="Pending">Pending</option>
                          <option value="Renewed">Renewed</option>
                          <option value="Expired">Expired</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      </div>

                      {/* Notes */}
                      <div className="col-12">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Notes / Remarks
                        </label>
                        <textarea
                          className="form-control form-control-sm"
                          rows="2"
                          placeholder="Policy endorsements, IDV details, notes..."
                          value={editForm.notes}
                          onChange={(e) =>
                            setEditForm({ ...editForm, notes: e.target.value })
                          }
                        ></textarea>
                      </div>
                    </div>
                  </div>

                  <div className="modal-footer bg-light py-2 px-4 border-top">
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      disabled={isSubmitting}
                      onClick={() => setShowEditModal(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1 fw-semibold"
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? (
                        <>
                          <span className="spinner-border spinner-border-sm" role="status"></span>
                          Saving...
                        </>
                      ) : (
                        <>
                          <i className="bi bi-save"></i>
                          Save Changes
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            RENEW MODAL (Renew Insurance Policy)
            =================================================================== */}
        {showRenewModal && (
          <div
            className="modal fade show d-block"
            tabIndex="-1"
            style={{ backgroundColor: "rgba(0,0,0,0.55)", zIndex: 1050 }}
          >
            <div className="modal-dialog modal-md modal-dialog-centered">
              <div className="modal-content shadow border-0 rounded-3">
                <form onSubmit={handleSaveRenew}>
                  <div className="modal-header bg-success text-white py-3 px-4">
                    <h5 className="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
                      <i className="bi bi-arrow-repeat"></i>
                      <span>Renew Policy for {renewForm.customer_name}</span>
                    </h5>
                    <button
                      type="button"
                      className="btn-close btn-close-white"
                      disabled={isSubmitting}
                      onClick={() => setShowRenewModal(false)}
                    ></button>
                  </div>

                  <div className="modal-body p-4">
                    <div className="row g-3">
                      <div className="col-12">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Insurance Provider <span className="text-danger">*</span>
                        </label>
                        <select
                          className="form-select form-select-sm"
                          value={renewForm.insurance_company}
                          onChange={(e) =>
                            setRenewForm({ ...renewForm, insurance_company: e.target.value })
                          }
                          required
                        >
                          <option value="">Select Insurance Company</option>
                          {companyList.map((c) => (
                            <option key={c.id || c.name} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-md-6">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          New Policy Number
                        </label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          value={renewForm.policy_number}
                          onChange={(e) =>
                            setRenewForm({ ...renewForm, policy_number: e.target.value })
                          }
                          required
                        />
                      </div>

                      <div className="col-md-6">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          New Premium (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          className="form-control form-control-sm"
                          value={renewForm.premium_amount}
                          onChange={(e) =>
                            setRenewForm({ ...renewForm, premium_amount: e.target.value })
                          }
                          required
                        />
                      </div>

                      <div className="col-md-6">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          New Start Date
                        </label>
                        <input
                          type="date"
                          className="form-control form-control-sm"
                          min={getTodayDate()}
                          onClick={(e) => {
                            try {
                              e.target.showPicker?.();
                            } catch (err) { }
                          }}
                          value={renewForm.policy_start_date}
                          onChange={(e) => {
                            let val = e.target.value;
                            const today = getTodayDate();
                            if (val && val < today) {
                              val = today;
                            }
                            setRenewForm({ ...renewForm, policy_start_date: val });
                          }}
                          required
                        />
                      </div>

                      <div className="col-md-6">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          New Expiry Date
                        </label>
                        <input
                          type="date"
                          className="form-control form-control-sm"
                          min={renewForm.policy_start_date || getTodayDate()}
                          onClick={(e) => {
                            try {
                              e.target.showPicker?.();
                            } catch (err) { }
                          }}
                          value={renewForm.policy_expiry_date}
                          onChange={(e) => {
                            let val = e.target.value;
                            const minD = renewForm.policy_start_date || getTodayDate();
                            if (val && val < minD) {
                              val = minD;
                            }
                            setRenewForm({ ...renewForm, policy_expiry_date: val });
                          }}
                          required
                        />
                      </div>

                      <div className="col-12">
                        <label className="form-label small fw-semibold text-dark mb-1">
                          Renewal Notes
                        </label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          value={renewForm.notes}
                          onChange={(e) =>
                            setRenewForm({ ...renewForm, notes: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div className="modal-footer bg-light py-2 px-4 border-top">
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      disabled={isSubmitting}
                      onClick={() => setShowRenewModal(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-success btn-sm d-inline-flex align-items-center gap-1 fw-semibold"
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? (
                        <>
                          <span className="spinner-border spinner-border-sm" role="status"></span>
                          Renewing...
                        </>
                      ) : (
                        <>
                          <i className="bi bi-check2-circle"></i>
                          Confirm Renewal
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            VIEW DETAILS MODAL
            =================================================================== */}
        {showViewModal && selectedRecord && (
          <div
            className="modal fade show d-block"
            tabIndex="-1"
            style={{ backgroundColor: "rgba(0,0,0,0.55)", zIndex: 1050 }}
          >
            <div className="modal-dialog modal-lg modal-dialog-centered">
              <div className="modal-content shadow border-0 rounded-3">
                <div className="modal-header bg-dark text-white py-3 px-4">
                  <h5 className="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
                    <i className="bi bi-shield-check"></i>
                    <span>Insurance Details</span>
                  </h5>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    onClick={() => setShowViewModal(false)}
                  ></button>
                </div>

                <div className="modal-body p-4">
                  <div className="row g-3">
                    {/* Customer Info */}
                    <div className="col-md-6">
                      <div className="card h-100 border p-3 bg-light">
                        <div className="fw-bold text-dark mb-2">Customer Information</div>
                        <div className="small mb-1">
                          <span className="text-muted">Name:</span>{" "}
                          <span className="fw-semibold">{selectedRecord.customer_name || "N/A"}</span>
                        </div>
                        <div className="small mb-1">
                          <span className="text-muted">Phone:</span>{" "}
                          <span>{selectedRecord.customer_phone || "-"}</span>
                        </div>
                        <div className="small mb-1">
                          <span className="text-muted">Email:</span>{" "}
                          <span>{selectedRecord.customer_email || "-"}</span>
                        </div>
                        <div className="small mb-1">
                          <span className="text-muted">City / Address:</span>{" "}
                          <span>{selectedRecord.customer_city || "-"}</span>
                        </div>
                      </div>
                    </div>

                    {/* Vehicle Info */}
                    <div className="col-md-6">
                      <div className="card h-100 border p-3 bg-light">
                        <div className="fw-bold text-dark mb-2">Vehicle Specification</div>
                        <div className="small mb-1">
                          <span className="text-muted">Model Variant:</span>{" "}
                          <span className="fw-semibold">{selectedRecord.model_variant || "Standard"}</span>
                        </div>
                        <div className="small mb-1">
                          <span className="text-muted">Vehicle / Reg No:</span>{" "}
                          <span className="badge bg-dark-subtle text-dark border ms-1">
                            {selectedRecord.vehicle_number || selectedRecord.registration_number || "Pending"}
                          </span>
                        </div>
                        <div className="small mb-1">
                        </div>
                      </div>
                    </div>

                    {/* Policy Info */}
                    <div className="col-12">
                      <div className="card border p-3">
                        <div className="fw-bold text-dark mb-2">Policy & Coverage Information</div>
                        <div className="row g-2">
                          <div className="col-md-4 small">
                            <span className="text-muted">Company:</span>{" "}
                            <span className="fw-semibold">{selectedRecord.insurance_company}</span>
                          </div>
                          <div className="col-md-4 small">
                            <span className="text-muted">Policy Number:</span>{" "}
                            <code>{selectedRecord.policy_number || "-"}</code>
                          </div>
                          <div className="col-md-4 small">
                            <span className="text-muted">Coverage Type:</span>{" "}
                            <span className="badge bg-primary-subtle text-primary border ms-1">
                              {selectedRecord.insurance_type}
                            </span>
                          </div>
                          <div className="col-md-4 small">
                            <span className="text-muted">Start Date:</span>{" "}
                            <span>{selectedRecord.policy_start_date || selectedRecord.delivery_date || "-"}</span>
                          </div>
                          <div className="col-md-4 small">
                            <span className="text-muted">Expiry Date:</span>{" "}
                            <span className="fw-bold text-danger">
                              {selectedRecord.policy_expiry_date || selectedRecord.insurance_expire_date || "-"}
                            </span>
                          </div>
                          <div className="col-md-4 small">
                            <span className="text-muted">Premium Amount:</span>{" "}
                            <span className="fw-bold text-success">
                              ₹{formatIndianCurrency(Number(selectedRecord.premium_amount || 0))}
                            </span>
                          </div>
                          <div className="col-md-4 small">
                            <span className="text-muted">Reminder Date:</span>{" "}
                            <span>{selectedRecord.reminder_date || "-"}</span>
                          </div>
                          <div className="col-md-4 small">
                            <span className="text-muted">Reminder Interval:</span>{" "}
                            <span>{selectedRecord.reminder_days_before || 15} days before</span>
                          </div>
                          <div className="col-md-4 small">
                            <span className="text-muted">Status:</span>{" "}
                            {renderStatusBadge(selectedRecord)}
                          </div>
                        </div>

                        {selectedRecord.notes && (
                          <div className="mt-3 pt-2 border-top small">
                            <span className="text-muted">Notes:</span>{" "}
                            <span className="text-dark fst-italic">{selectedRecord.notes}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Previous Policies & Renewal History */}
                    <div className="col-12">
                      <div className="card border p-3 bg-light-subtle">
                        <div className="d-flex align-items-center justify-content-between mb-2">
                          <div className="fw-bold text-dark d-flex align-items-center gap-2">
                            <i className="bi bi-clock-history text-primary"></i>
                            <span>Previous Policies & Renewal History</span>
                          </div>
                          <span className="badge bg-primary-subtle text-primary border px-2 py-1" style={{ fontSize: "11px" }}>
                            {selectedRecord.renewal_history?.length || 0} Previous Policy Record(s)
                          </span>
                        </div>

                        {selectedRecord.renewal_history && selectedRecord.renewal_history.length > 0 ? (
                          <div className="table-responsive border rounded bg-white">
                            <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: "12px" }}>
                              <thead className="table-light">
                                <tr className="text-muted text-uppercase" style={{ fontSize: "11px" }}>
                                  <th>#</th>
                                  <th>Company</th>
                                  <th>Policy Number</th>
                                  <th>Coverage</th>
                                  <th>Period</th>
                                  <th>Premium</th>
                                  <th>Renewed On</th>
                                  <th>Remarks</th>
                                </tr>
                              </thead>
                              <tbody>
                                {selectedRecord.renewal_history.map((hist, idx) => (
                                  <tr key={hist.id || idx}>
                                    <td className="fw-bold text-muted">#{idx + 1}</td>
                                    <td className="fw-semibold text-dark">{hist.insurance_company}</td>
                                    <td>
                                      <code className="text-primary">{hist.policy_number || "-"}</code>
                                    </td>
                                    <td>
                                      <span className="badge bg-light text-dark border">
                                        {hist.insurance_type}
                                      </span>
                                    </td>
                                    <td>
                                      <span>{hist.policy_start_date || "-"}</span>
                                      <span className="text-muted mx-1">to</span>
                                      <span className="fw-semibold text-danger">{hist.policy_expiry_date || "-"}</span>
                                    </td>
                                    <td className="fw-bold text-dark">
                                      ₹{formatIndianCurrency(Number(hist.premium_amount || 0))}
                                    </td>
                                    <td className="text-muted small">
                                      {hist.renewed_at || "-"}
                                    </td>
                                    <td className="text-muted small fst-italic">
                                      {hist.notes || "-"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="text-muted small fst-italic py-3 text-center bg-white rounded border">
                            <i className="bi bi-info-circle me-1"></i>
                            No previous renewal history records yet. (This is the original policy)
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="modal-footer bg-light py-2 px-4 border-top">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowViewModal(false)}
                  >
                    Close
                  </button>
                  {recordView !== "trash" && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setShowViewModal(false);
                        handleOpenEdit(selectedRecord);
                      }}
                    >
                      <i className="bi bi-pencil me-1"></i> Edit Record
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Move to Trash Confirmation Modal */}
        {trashTarget && (
          <div className="modal fade show d-block" style={{ backgroundColor: "rgba(0,0,0,0.55)", zIndex: 1060 }} tabIndex="-1">
            <div className="modal-dialog modal-dialog-centered modal-sm" style={{ maxWidth: "420px" }}>
              <div className="modal-content border-0 shadow-lg rounded-3 overflow-hidden">
                <div className="modal-header bg-danger text-white py-2.5 px-3">
                  <h6 className="modal-title fw-bold mb-0 d-flex align-items-center gap-2 text-white">
                    <i className="bi bi-trash-fill"></i>
                    <span>Move to Trash</span>
                  </h6>
                  <button type="button" className="btn-close btn-close-white" disabled={isProcessingTrash} onClick={() => setTrashTarget(null)}></button>
                </div>
                <div className="modal-body p-4 text-center">
                  <p className="mb-2 text-dark">
                    Move insurance record for <strong>{trashTarget.customer_name || "Customer"}</strong> to Trash?
                  </p>
                  <div className="small text-muted">
                    {trashTarget.model_variant || trashTarget.vehicle_name || ""}
                    {trashTarget.policy_number ? ` • Policy: ${trashTarget.policy_number}` : ""}
                  </div>
                  <div className="small text-muted mt-2">You can restore this record anytime from Insurance Trash.</div>
                </div>
                <div className="modal-footer bg-light py-2 px-3 d-flex justify-content-between">
                  <button type="button" className="btn btn-outline-secondary btn-sm" disabled={isProcessingTrash} onClick={() => setTrashTarget(null)}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-danger btn-sm d-inline-flex align-items-center gap-1" disabled={isProcessingTrash} onClick={handleConfirmMoveToTrash}>
                    <i className="bi bi-trash"></i>
                    <span>{isProcessingTrash ? "Moving..." : "Move to Trash"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Restore Confirmation Modal */}
        {restoreTarget && (
          <div className="modal fade show d-block" style={{ backgroundColor: "rgba(0,0,0,0.55)", zIndex: 1060 }} tabIndex="-1">
            <div className="modal-dialog modal-dialog-centered modal-sm" style={{ maxWidth: "420px" }}>
              <div className="modal-content border-0 shadow-lg rounded-3 overflow-hidden">
                <div className="modal-header bg-success text-white py-2.5 px-3">
                  <h6 className="modal-title fw-bold mb-0 d-flex align-items-center gap-2 text-white">
                    <i className="bi bi-arrow-counterclockwise"></i>
                    <span>Restore Insurance Record</span>
                  </h6>
                  <button type="button" className="btn-close btn-close-white" disabled={isProcessingTrash} onClick={() => setRestoreTarget(null)}></button>
                </div>
                <div className="modal-body p-4 text-center">
                  <p className="mb-2 text-dark">
                    Restore insurance record for <strong>{restoreTarget.customer_name || "Customer"}</strong> back to active records?
                  </p>
                  <div className="small text-muted">
                    {restoreTarget.model_variant || restoreTarget.vehicle_name || ""}
                    {restoreTarget.policy_number ? ` • Policy: ${restoreTarget.policy_number}` : ""}
                  </div>
                </div>
                <div className="modal-footer bg-light py-2 px-3 d-flex justify-content-between">
                  <button type="button" className="btn btn-outline-secondary btn-sm" disabled={isProcessingTrash} onClick={() => setRestoreTarget(null)}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-success btn-sm d-inline-flex align-items-center gap-1" disabled={isProcessingTrash} onClick={handleConfirmRestore}>
                    <i className="bi bi-check-circle"></i>
                    <span>{isProcessingTrash ? "Restoring..." : "Yes, Restore"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Permanent Force Delete Confirmation Modal */}
        {forceDeleteTarget && (
          <div className="modal fade show d-block" style={{ backgroundColor: "rgba(0,0,0,0.55)", zIndex: 1060 }} tabIndex="-1">
            <div className="modal-dialog modal-dialog-centered modal-sm" style={{ maxWidth: "420px" }}>
              <div className="modal-content border-0 shadow-lg rounded-3 overflow-hidden">
                <div className="modal-header bg-danger text-white py-2.5 px-3">
                  <h6 className="modal-title fw-bold mb-0 d-flex align-items-center gap-2 text-white">
                    <i className="bi bi-exclamation-triangle-fill"></i>
                    <span>Delete Permanently</span>
                  </h6>
                  <button type="button" className="btn-close btn-close-white" disabled={isProcessingTrash} onClick={() => setForceDeleteTarget(null)}></button>
                </div>
                <div className="modal-body p-4 text-center">
                  <p className="mb-2 text-dark">
                    Permanently delete insurance record for <strong>{forceDeleteTarget.customer_name || "Customer"}</strong>?
                  </p>
                  <div className="small text-danger fw-bold mt-2">
                    This action cannot be undone. Renewal history for this policy will also be removed.
                  </div>
                </div>
                <div className="modal-footer bg-light py-2 px-3 d-flex justify-content-between">
                  <button type="button" className="btn btn-outline-secondary btn-sm" disabled={isProcessingTrash} onClick={() => setForceDeleteTarget(null)}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-danger btn-sm d-inline-flex align-items-center gap-1" disabled={isProcessingTrash} onClick={handleConfirmForceDelete}>
                    <i className="bi bi-trash3-fill"></i>
                    <span>{isProcessingTrash ? "Deleting..." : "Delete Forever"}</span>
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
