"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import axios from "axios";
import { useToast } from "@/app/components/Toast";
import BookingKpiCards from "./BookingKpiCards";
import CustomLoader from "@/components/common/CustomLoader";

export default function ReceptionistDashboard() {
  const { showToast } = useToast();
  const pathname = usePathname();
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

  // Dynamic basePath based on current route
  const isReceptionistRoute = pathname?.startsWith("/receptionist");
  const basePath = isReceptionistRoute ? "/receptionist" : "/admin";

  // Live Statistics State
  const [stats, setStats] = useState(null);
  const [isLoadingStats, setIsLoadingStats] = useState(true);

  // Assign Modal state
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedLeadToAssign, setSelectedLeadToAssign] = useState(null);
  const [selectedExecutiveId, setSelectedExecutiveId] = useState("");
  const [assignRemarks, setAssignRemarks] = useState("");
  const [isSubmittingAssign, setIsSubmittingAssign] = useState(false);

  // Fetch Live Dashboard Statistics (KPIs, Unassigned Leads, Recent Inquiries, Today's Follow-ups)
  const fetchDashboardStats = async () => {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      let res;
      try {
        res = await axios.get(`${API_URL}/dashboard/receptionist-stats`, { headers });
      } catch (err) {
        // Fallback to /dashboard/stats with role query
        res = await axios.get(`${API_URL}/dashboard/stats?role=Receptionist`, { headers });
      }

      if (res?.data?.status && res?.data?.data) {
        setStats(res.data.data);
      }
    } catch (e) {
      console.error("Failed to fetch receptionist dashboard stats:", e);
    } finally {
      setIsLoadingStats(false);
    }
  };

  useEffect(() => {
    fetchDashboardStats();

    const handleUpdate = () => {
      fetchDashboardStats();
    };

    window.addEventListener("csd_approvals_updated", handleUpdate);
    window.addEventListener("focus", handleUpdate);
    return () => {
      window.removeEventListener("csd_approvals_updated", handleUpdate);
      window.removeEventListener("focus", handleUpdate);
    };
  }, []);

  // Open Assign Lead Modal
  const handleOpenAssignModal = (lead) => {
    setSelectedLeadToAssign(lead);
    setSelectedExecutiveId("");
    setAssignRemarks("");
    setShowAssignModal(true);
  };

  // Confirm Lead Assignment via API
  const handleConfirmAssign = async (e) => {
    e.preventDefault();
    if (!selectedLeadToAssign || !selectedExecutiveId) {
      showToast("Please select a sales executive to assign.", "warning");
      return;
    }

    setIsSubmittingAssign(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const executivesList = stats?.executives || [];
      const exec = executivesList.find((ex) => String(ex.id) === String(selectedExecutiveId));
      const execName = exec ? exec.name : "Sales Executive";

      await axios.post(
        `${API_URL}/leads/bulk-assign`,
        {
          ids: [selectedLeadToAssign.id],
          assigned_to: selectedExecutiveId,
          assigned_user_name: execName,
          remarks: assignRemarks || "Assigned via Backoffice",
        },
        { headers }
      );

      showToast(`Lead "${selectedLeadToAssign.name}" successfully assigned to ${execName}!`, "success");
      setShowAssignModal(false);
      setSelectedLeadToAssign(null);
      setAssignRemarks("");
      fetchDashboardStats();
      window.dispatchEvent(new Event("csd_approvals_updated"));
    } catch (err) {
      console.error("Assign lead error:", err);
      showToast(err.response?.data?.message || "Failed to assign lead. Please try again.", "error");
    } finally {
      setIsSubmittingAssign(false);
    }
  };

  const kpis = stats?.kpis || {};
  const unassignedLeads = stats?.unassigned_leads || [];
  const inquiries = stats?.recent_inquiries || [];
  const todayFollowups = stats?.today_followups || [];
  const executives = stats?.executives || [];

  return (
    <div className="container-fluid px-0 pb-5">
      {/* ----------------------------------------------------
          1. HEADER SECTION: Backoffice Desk
          ---------------------------------------------------- */}
      <div className="mb-4">
        <h1
          className="fw-bolder mb-1 text-dark ui-title-fs-30-spaced"
        >
          Backoffice Desk
        </h1>
        <p className="text-secondary small mb-0">
          Live overview of incoming traffic and immediate actions.
        </p>
      </div>

      {/* ----------------------------------------------------
          2. CORE KPI STAT CARDS
          ---------------------------------------------------- */}
      <div className="row g-3 mb-4 row-cols-2 row-cols-sm-3 row-cols-md-4 row-cols-xl">
        {/* Card 1: TOTAL LEADS */}
        <div className="col">
          <Link
            href={`${basePath}/leads?status=all`}
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view all leads"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                TOTAL LEADS
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg"
              >
                {kpis.lead_growth || "↑ 0%"}
              </span>
            </div>
            <div className="fw-bolder text-dark ui-box-fs-30">
              {isLoadingStats ? "..." : (kpis.total_leads ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-funnel text-primary"></i> All Inquiries
            </div>
          </Link>
        </div>

        {/* Card: WORKING LEADS */}
        <div className="col">
          <div className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-dark">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced">
                WORKING LEADS
              </span>
              <span className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg-2">
                Active
              </span>
            </div>
            <div className="fw-bolder text-dark ui-box-fs-30">
              {isLoadingStats ? "..." : (kpis.working_leads ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-layers text-primary"></i> New, Follow-Up &amp; Quoted
            </div>
          </div>
        </div>

        {/* Card: NEW LEADS */}
        <div className="col">
          <Link
            href={`${basePath}/leads?status=New`}
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view new leads"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                NEW LEADS
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg-2"
              >
                New
              </span>
            </div>
            <div className="fw-bolder ui-box-fs-30-color">
              {isLoadingStats ? "..." : (kpis.new_leads ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-person-plus text-primary"></i> Fresh Inquiries
            </div>
          </Link>
        </div>

        {/* Card 2: TOTAL FOLLOW-UP */}
        <div className="col">
          <Link
            href={`${basePath}/follow-up`}
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view follow-up hub"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                TOTAL FOLLOW-UP
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg-3"
              >
                Active
              </span>
            </div>
            <div className="fw-bolder text-dark ui-box-fs-30">
              {isLoadingStats ? "..." : (kpis.total_follow_up ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-telephone text-warning"></i> Call Pipeline
            </div>
          </Link>
        </div>

        {/* Card 4: BOOKING DONE */}
        <div className="col">
          <Link
            href={`${basePath}/leads?status=Booking Done`}
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view booking done leads"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                BOOKING DONE
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg"
              >
                Done
              </span>
            </div>
            <div className="fw-bolder ui-box-fs-30-color-2">
              {isLoadingStats ? "..." : (kpis.total_deal_booking ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-trophy text-success"></i> Booked
            </div>
          </Link>
        </div>

        {/* Card 5: TOTAL DROP */}
        <div className="col">
          <Link
            href={`${basePath}/leads?status=Drop`}
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view dropped leads"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                TOTAL DROP
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg-4"
              >
                Drop
              </span>
            </div>
            <div className="fw-bolder ui-box-fs-30-color-3">
              {isLoadingStats ? "..." : (kpis.total_drop ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-slash-circle text-warning"></i> Dropped
            </div>
          </Link>
        </div>

        {/* Card 6: TOTAL LOST */}
        <div className="col">
          <Link
            href={`${basePath}/leads?status=Lost`}
            className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
            title="Click to view lost leads"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span
                className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
              >
                TOTAL LOST
              </span>
              <span
                className="badge fw-bold px-2 py-1 rounded-pill ui-text-fs-11-bg-5"
              >
                Lost
              </span>
            </div>
            <div className="fw-bolder ui-box-fs-30-color-4">
              {isLoadingStats ? "..." : (kpis.total_lost ?? 0)}
            </div>
            <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
              <i className="bi bi-x-circle text-danger"></i> Closed
            </div>
          </Link>
        </div>

        {/* Cards: TODAY'S BOOKINGS & THIS MONTH BOOKINGS */}
        <BookingKpiCards dealsPath={`${basePath}/deals`} kpis={kpis} isLoadingStats={isLoadingStats} />
      </div>

        

      {/* ----------------------------------------------------
          3. MAIN LAYOUT: 2 COLUMNS (Left: Unassigned & Recent Inquiries, Right: Today's Follow-ups)
          ---------------------------------------------------- */}
      <div className="row g-4">
        {/* Left Column (Desktop: col-lg-7, col-xl-8) */}
        <div className="col-12 col-lg-7 col-xl-8">
          {/* SECTION: UNASSIGNED LEADS (Action Required - Real Database Leads) */}
          <div
            className="card border rounded-4 p-3 bg-white shadow-sm mb-4 position-relative overflow-hidden receptionist-dashboard-box"
          >
            <div className="d-flex align-items-center justify-content-between mb-3">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-exclamation-triangle-fill text-danger fs-5"></i>
                <h5 className="fw-bold text-dark mb-0 fs-6">Unassigned Leads</h5>
              </div>
              {unassignedLeads.length > 0 ? (
                <span
                  className="badge fw-bold px-2 py-1 rounded-2 ui-text-fs-12-bg"
                >
                  {unassignedLeads.length} Action Required
                </span>
              ) : (
                <span
                  className="badge fw-bold px-2 py-1 rounded-2 receptionist-dashboard-text"
                >
                  All Assigned
                </span>
              )}
            </div>

            {isLoadingStats ? (
              <div className="text-center py-3 text-muted small">Loading unassigned leads...</div>
            ) : unassignedLeads.length === 0 ? (
              <div className="text-center py-4">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center mx-auto mb-2 receptionist-dashboard-box-2"
                >
                  <i className="bi bi-check2-circle fs-4"></i>
                </div>
                <div className="fw-bold text-dark small mb-1">No unassigned leads</div>
                <div className="text-muted small ui-box-fs-12-2">
                  All incoming leads have been assigned to sales executives.
                </div>
              </div>
            ) : (
              <div className="d-flex flex-column gap-3">
                {unassignedLeads.slice(0, 3).map((lead) => (
                  <div
                    key={lead.id}
                    className="p-3 rounded-3 border bg-white shadow-sm receptionist-dashboard-box-3"
                  >
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                      <div className="d-flex align-items-center gap-3">
                        <div
                          className="d-flex align-items-center justify-content-center rounded-3 fw-bold text-secondary receptionist-dashboard-box-4"
                        >
                          {lead.initials}
                        </div>
                        <div>
                          <h6 className="fw-bold text-dark mb-0 small">{lead.name}</h6>
                          <span className="text-secondary small ui-box-fs-12-2">
                            {lead.vehicle} • {lead.source}
                          </span>
                          <div className="text-muted ui-text-fs-12">
                            Created {lead.time} {lead.phone ? `• ${lead.phone}` : ""}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="btn bg-white border px-3 py-2 fw-semibold shadow-sm text-center receptionist-dashboard-btn"
                        onClick={() => handleOpenAssignModal(lead)}
                      >
                        <i className="bi bi-person-check me-1"></i> Assign Lead
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SECTION: RECENT INQUIRIES (Real Database Leads) */}
          <div className="card border rounded-4 p-3 bg-white shadow-sm mb-4">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold text-dark mb-0 fs-6">Recent Inquiries</h5>
              <Link
                href={`${basePath}/leads`}
                className="btn btn-sm btn-link text-secondary p-0 text-decoration-none small"
              >
                View All <i className="bi bi-chevron-right fs-8"></i>
              </Link>
            </div>

            {/* Inquiries Table / List */}
            <div className="table-responsive">
              <table className="table table-borderless align-middle mb-0 receptionist-dashboard-table">
                <thead>
                  <tr className="receptionist-dashboard-row">
                    <th className="text-secondary fw-semibold text-uppercase ps-3 pb-2 ui-head-cell">
                      Contact
                    </th>
                    <th className="text-secondary fw-semibold text-uppercase px-2 pb-2 ui-head-cell">
                      Vehicle Interest
                    </th>
                    <th className="text-secondary fw-semibold text-uppercase px-2 pb-2 receptionist-dashboard-head-cell">
                      Source
                    </th>
                    <th className="text-secondary fw-semibold text-uppercase text-end pe-3 pb-2 ui-head-cell-2">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isLoadingStats ? (
                    <tr>
                      <td colSpan="4" className="text-center py-4 text-muted small">
                        Loading inquiries...
                      </td>
                    </tr>
                  ) : inquiries.length === 0 ? (
                    <tr>
                      <td colSpan="4" className="text-center py-4 text-muted small">
                        No recent inquiries found.
                      </td>
                    </tr>
                  ) : (
                    inquiries.map((inq, idx) => (
                      <tr className={`${idx < inquiries.length - 1 ? "receptionist-dashboard-row-2" : "ui-box-bordered"}`}
                        key={inq.id || idx}
                      >
                        {/* Contact */}
                        <td className="ps-3 py-3">
                          <div className="fw-bold text-dark small">{inq.contact}</div>
                          <div className="text-muted ui-text-fs-12-2">
                            {inq.time}
                          </div>
                        </td>

                        {/* Vehicle Interest */}
                        <td className="px-2 py-3">
                          <div className="small text-dark fw-medium ui-box-fs-13-2">
                            {inq.vehicle}
                          </div>
                        </td>

                        {/* Source */}
                        <td className="px-2 py-3">
                          <div className="d-flex align-items-center gap-2 small text-secondary">
                            <i className={`bi ${inq.sourceIcon} fs-6`}></i>
                            <span className="ui-box-fs-13-2">{inq.source}</span>
                          </div>
                        </td>

                        {/* Status Badge */}
                        <td className="pe-3 py-3 text-end">
                          <span
                            className="badge fw-bold px-2 py-1 rounded-1 ui-text-fs-11-spaced"
                            style={{ backgroundColor: inq.statusBadge?.bg || "#F4F8E8", color: inq.statusBadge?.color || "#4D5D25", border: `1px solid ${inq.statusBadge?.border || "#E2E8F0"}` }}
                          >
                            {inq.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* View All Inquiries Footer Link */}
            <div className="text-center pt-3 border-top mt-2 ui-divider-bordered">
              <Link
                href={`${basePath}/leads`}
                className="fw-bold text-decoration-none small receptionist-dashboard-link"
              >
                View All Inquiries
              </Link>
            </div>
          </div>
        </div>

        {/* Right Column (Desktop: col-lg-5, col-xl-4) */}
        <div className="col-12 col-lg-5 col-xl-4">
          {/* SECTION: TODAY'S FOLLOW-UPS (Real Database Follow-ups Scheduled Today) */}
          <div className="card border rounded-4 p-3 bg-white shadow-sm mb-4">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold text-dark mb-0 fs-6">Today&apos;s Follow-ups</h5>
              {todayFollowups.length > 0 && (
                <span
                  className="badge fw-semibold rounded-pill px-2 py-1 ui-text-fs-12-bg-2"
                >
                  {todayFollowups.length} Due Today
                </span>
              )}
            </div>

            {isLoadingStats ? (
              <div className="text-center py-4 text-muted small">Loading today&apos;s follow-ups...</div>
            ) : todayFollowups.length === 0 ? (
              <div className="text-center py-4">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center mx-auto mb-2 receptionist-dashboard-box-5"
                >
                  <i className="bi bi-calendar-check fs-5"></i>
                </div>
                <div className="fw-semibold text-dark small mb-1">No follow-ups due today</div>
                <div className="text-muted small receptionist-dashboard-box-6">
                  All scheduled follow-ups for today are clear.
                </div>
              </div>
            ) : (
              <div className="d-flex flex-column gap-3">
                {todayFollowups.map((item, idx) => (
                  <div key={item.id || idx} className="d-flex align-items-start gap-3">
                    {/* Left Time */}
                    <div
                      className="fw-bold text-secondary text-end pt-1 receptionist-dashboard-box-7"
                    >
                      {item.time}
                    </div>

                    {/* Timeline Status Icon */}
                    <div className="pt-1">
                      {item.type === "done" ? (
                        <div
                          className="d-flex align-items-center justify-content-center rounded-circle border receptionist-dashboard-box-8"
                        >
                          <i className="bi bi-check"></i>
                        </div>
                      ) : (
                        <div
                          className="d-flex align-items-center justify-content-center rounded-circle border receptionist-dashboard-box-9"
                        >
                          <i className="bi bi-record-fill"></i>
                        </div>
                      )}
                    </div>

                    {/* Right Followup Card Content */}
                    <div
                      className={`flex-fill p-3 rounded-3 ${item.type === "active" ? "receptionist-dashboard-box-10" : "receptionist-dashboard-box-11"}`}
                    >
                      <h6
                        className={`mb-0 small ${
                          item.type === "done" ? "text-muted" : "fw-bold text-dark"
                        }`}
                      >
                        {item.name}
                      </h6>
                      <div className="text-secondary small mt-1 ui-box-fs-12-2">
                        {item.vehicle} {item.note ? `• ${item.note}` : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ----------------------------------------------------
          4. MODAL: Assign Lead to Sales Executive
          ---------------------------------------------------- */}
      {showAssignModal && selectedLeadToAssign && (
        <div className="modal-backdrop-custom">
          <div className="modal-dialog-custom modal-md" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-custom ui-box-bg-color-2">
              <h5 className="modal-title-custom text-white mb-0 fs-6">
                <i className="bi bi-person-check-fill me-2"></i> Assign Lead to Sales Executive
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowAssignModal(false);
                  setSelectedLeadToAssign(null);
                }}
              ></button>
            </div>

            <form onSubmit={handleConfirmAssign}>
              <div className="modal-body-custom">
                <div className="p-3 rounded-3 mb-3 ui-box-bg-bordered-2">
                  <div className="fw-bold text-dark">{selectedLeadToAssign.name}</div>
                  <div className="text-secondary small">
                    {selectedLeadToAssign.vehicle} • {selectedLeadToAssign.source}
                  </div>
                  {selectedLeadToAssign.phone && (
                    <div className="text-muted small mt-1">
                      <i className="bi bi-telephone me-1"></i> {selectedLeadToAssign.phone}
                    </div>
                  )}
                </div>

                <div className="mb-3">
                  <label className="form-label fw-semibold small">Select Sales Executive *</label>
                  <select
                    className="form-select"
                    value={selectedExecutiveId}
                    onChange={(e) => setSelectedExecutiveId(e.target.value)}
                    required
                  >
                    <option value="">-- Choose Sales Executive --</option>
                    {executives.map((exec) => (
                      <option key={exec.id} value={exec.id}>
                        {exec.name} ({exec.role || "Sales Executive"})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mb-3">
                  <label className="form-label fw-semibold small">Assignment Notes / Remarks</label>
                  <textarea
                    className="form-control"
                    rows="2"
                    placeholder="e.g. Interested in finance, walk-in customer..."
                    value={assignRemarks}
                    onChange={(e) => setAssignRemarks(e.target.value)}
                  ></textarea>
                </div>
              </div>

              <div className="modal-footer-custom">
                <button
                  type="button"
                  className="btn btn-light border px-3"
                  onClick={() => {
                    setShowAssignModal(false);
                    setSelectedLeadToAssign(null);
                  }}
                  disabled={isSubmittingAssign}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn text-white px-4 fw-semibold ui-btn-bg"
                  disabled={isSubmittingAssign || !selectedExecutiveId}
                >
                  {isSubmittingAssign && <CustomLoader variant="inline" className="me-1" />}{isSubmittingAssign ? "Assigning..." : "Confirm Assignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
