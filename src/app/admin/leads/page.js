"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import axios from "axios";
import { usePathname, useRouter } from "next/navigation";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import { hasPermission, hasRole, normalizeRole } from "@/utils/auth";
import LeadImportModal from "./LeadImportModal";
import ConvertDealModal from "./ConvertDealModal";
import dealApi, { getConvertedLeadIds } from "@/services/dealApi";
import Pagination from "@/components/common/Pagination";
import discountApprovalApi from "@/services/discountApprovalApi";
import callRecordingApi from "@/services/callRecordingApi";
import {
  MANUAL_FOLLOW_UP_STATUS_OPTIONS,
  isRecordingEligibleStatus,
  getCurrentTimeHHMM,
  toTimeInputValue,
  extractApiErrorMessage,
  isLeadBookingDone,
} from "@/utils/followUpOptions";
import CustomLoader from "@/components/common/CustomLoader";
import useAsyncAction from "@/utils/useAsyncAction";
import DateInput from "@/components/common/DateInput";
import { formatDateDDMMYYYY } from "@/utils/dateFormat";

// Helper to filter brands based on vehicle segment
const isBrandMatchingSegment = (brand, segment) => {
  if (!segment || !brand) return true;
  const vt = brand.vehicle_type || brand.vehicle_segment || brand.segment;
  if (!vt) return true;
  const segNormalized = String(segment).toLowerCase().trim();
  const segNum = segNormalized.includes("2") ? "2" : segNormalized.includes("4") ? "4" : "";

  if (Array.isArray(vt)) {
    return vt.some((t) => {
      const s = String(t).toLowerCase().trim();
      return s === segNormalized || (segNum && s.includes(segNum));
    });
  }

  if (typeof vt === "string") {
    const s = vt.toLowerCase().trim();
    return s === segNormalized || (segNum && s.includes(segNum));
  }

  return true;
};

export const STATIC_LEAD_STATUSES = [
  "New",
  "Follow-up",
  "Quotation Sent",
  "Booking Done",
  "Lost / Drop",
];

export const renderLeadStatusBadge = (statusName) => {
  const s = (statusName || "New").trim();
  const sLower = s.toLowerCase();
  if (sLower === "new") {
    return (
      <span
        className="badge bg-primary-subtle text-primary border border-primary-subtle fw-semibold ui-text-fs-11-5"
      >
        <i className="bi bi-stars me-1 ui-icon-fs-9"></i>
        New
      </span>
    );
  }
  if (sLower.includes("follow") || sLower.includes("discount")) {
    return (
      <span
        className="badge bg-warning-subtle text-dark border border-warning-subtle fw-semibold ui-text-fs-11-5"
      >
        <i className="bi bi-telephone-forward me-1 ui-icon-fs-9"></i>
        Follow-up
      </span>
    );
  }
  if (sLower.includes("quotation") || sLower.includes("quote")) {
    return (
      <span
        className="badge bg-info-subtle text-dark border border-info-subtle fw-semibold ui-text-fs-11-5"
      >
        <i className="bi bi-file-earmark-spreadsheet me-1 ui-icon-fs-9"></i>
        Quotation Sent
      </span>
    );
  }
  if (sLower.includes("deal") || sLower.includes("booking") || sLower.includes("won")) {
    return (
      <span
        className="badge bg-success-subtle text-success border border-success-subtle fw-semibold ui-text-fs-11-5"
      >
        <i className="bi bi-trophy-fill me-1 ui-icon-fs-9"></i>
        Booking Done
      </span>
    );
  }
  if (sLower.includes("drop") || sLower.includes("lost")) {
    return (
      <span
        className="badge bg-danger-subtle text-danger border border-danger-subtle fw-semibold ui-text-fs-11-5"
      >
        <i className="bi bi-x-circle-fill me-1 ui-icon-fs-9"></i>
        Lost / Drop
      </span>
    );
  }
  return (
    <span
      className="badge bg-secondary-subtle text-dark border border-secondary fw-semibold ui-text-fs-11-5"
    >
      {s}
    </span>
  );
};

export default function LeadsPage() {
  const { run, isPending } = useAsyncAction();
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const [currentUser, setCurrentUser] = useState(null);
  const [approvalsTick, setApprovalsTick] = useState(0);

  useEffect(() => {
    const user = localStorage.getItem("user");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user) setCurrentUser(JSON.parse(user));

    const handleApprovalsUpdated = () => setApprovalsTick((t) => t + 1);
    window.addEventListener("csd_approvals_updated", handleApprovalsUpdated);
    return () => window.removeEventListener("csd_approvals_updated", handleApprovalsUpdated);
  }, []);

  // Sync statusFilter from URL query parameters (e.g. /admin/leads?status=Follow-up)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlStatus = params.get("status");
      if (urlStatus !== null) {
        if (urlStatus === "all" || urlStatus === "" || urlStatus === "All") {
          setStatusFilter("");
        } else {
          const sLower = urlStatus.toLowerCase();
          if (sLower === "working") {
            setStatusFilter("Working");
          } else if (sLower.includes("follow")) {
            setStatusFilter("Follow-up");
          } else if (sLower.includes("quote") || sLower.includes("quotation")) {
            setStatusFilter("Quotation Sent");
          } else if (sLower.includes("deal") || sLower.includes("booking") || sLower.includes("won")) {
            setStatusFilter("Booking Done");
          } else if (sLower.includes("drop") || sLower.includes("lost")) {
            setStatusFilter("Lost / Drop");
          } else if (sLower.includes("new")) {
            setStatusFilter("New");
          } else {
            setStatusFilter(urlStatus);
          }
        }
      }
      const urlStart = params.get("start_date") || params.get("from_date");
      const urlEnd = params.get("end_date") || params.get("to_date");
      if (urlStart) setStartDate(urlStart);
      if (urlEnd) setEndDate(urlEnd);
    }
  }, [pathname]);
  const can = (permission) => hasPermission(permission, currentUser);
  const isSalesManager =
    hasRole(["sales_manager", "manager"], currentUser) ||
    (typeof pathname === "string" && pathname.startsWith("/sales-manager"));
  const roleNorm = normalizeRole(currentUser?.role);
  const isSuperAdmin = roleNorm === "super_admin" || roleNorm === "admin";
  const isAccountantUser =
    roleNorm === "accountant" ||
    (typeof pathname === "string" && pathname.startsWith("/accountant"));
  const isSalesExecutive =
    roleNorm === "sales_executive" ||
    roleNorm === "sales" ||
    roleNorm === "executive" ||
    (typeof pathname === "string" && pathname.startsWith("/sales-executive"));
  const selfAssignLabel = currentUser?.name
    ? `${currentUser.name} (${currentUser.role || "Sales Executive"})`
    : "";

  const getLeadsBaseHref = () => {
    if (roleNorm === "sales_executive" || roleNorm === "sales" || roleNorm === "executive") {
      return "/sales-executive/leads";
    }
    if (roleNorm === "sales_manager" || roleNorm === "manager") {
      return "/sales-manager/leads";
    }
    if (roleNorm === "receptionist" || roleNorm === "backoffice") {
      return "/receptionist/leads";
    }
    if (roleNorm === "accountant") {
      return "/accountant/leads";
    }
    return "/admin/leads";
  };

  const getLeadProfileHref = (leadId) => {
    if (!leadId) return "#";
    const r = currentUser ? normalizeRole(currentUser.role) : "";
    if (r === "sales_executive" || r === "sales" || r === "executive") {
      return `/sales-executive/leads/${leadId}`;
    }
    return `/admin/leads/${leadId}`;
  };

  // API Base URL
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

  // 1. Component States
  const [leads, setLeads] = useState([]);
  const [brands, setBrands] = useState([]);
  const [sources, setSources] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Dedicated Pipeline Stats State from Backend API
  const [pipelineStats, setPipelineStats] = useState({
    total_active_pipeline: 0,
    hot_inquiries: 0,
    four_wheeler_inquiries: 0,
    two_wheeler_inquiries: 0,
    total_leads: 0,
  });

  // Convert Deal State & Three dots menu state
  const [convertDealTarget, setConvertDealTarget] = useState(null);
  const [activeActionMenuId, setActiveActionMenuId] = useState(null);
  const [convertedLeadIds, setConvertedLeadIds] = useState([]);

  // Selection & Bulk Action States
  const [selectedLeadIds, setSelectedLeadIds] = useState([]);
  const [showBulkAssignModal, setShowBulkAssignModal] = useState(false);
  const [bulkAssignUser, setBulkAssignUser] = useState("");
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [openStatusDropdown, setOpenStatusDropdown] = useState(false);
  const [openPriorityDropdown, setOpenPriorityDropdown] = useState(false);

  // Assignment History State for View Modal
  const [leadAssignmentHistory, setLeadAssignmentHistory] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Filter States
  const [recordView, setRecordView] = useState("active"); // "active" | "trash"
  const [searchTerm, setSearchTerm] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [segmentFilter, setSegmentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("New");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const getTodayDate = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  // Modal States
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [followUpRecordingFile, setFollowUpRecordingFile] = useState(null);
  const [viewLead, setViewLead] = useState(null);
  const [editLead, setEditLead] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState(null);
  const [isDeletingPermanent, setIsDeletingPermanent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Duplicate Phone Check States (Task 6)
  const [duplicateLeadInfo, setDuplicateLeadInfo] = useState(null);
  const [confirmedDuplicatePhone, setConfirmedDuplicatePhone] = useState("");
  const [pendingDuplicateSubmit, setPendingDuplicateSubmit] = useState(false);

  // Follow-Up Interaction Modal States
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [followUpTarget, setFollowUpTarget] = useState(null);
  const [isSubmittingFollowUp, setIsSubmittingFollowUp] = useState(false);
  const [leadFollowUpHistory, setLeadFollowUpHistory] = useState([]);
  const [isLoadingFollowUps, setIsLoadingFollowUps] = useState(false);
  const [leadQuotationsHistory, setLeadQuotationsHistory] = useState([]);
  const [isLoadingLeadQuotations, setIsLoadingLeadQuotations] = useState(false);

  // Cascading Brand -> Model -> Variant States for Add Lead Modal
  const [addModels, setAddModels] = useState([]);
  const [addVariants, setAddVariants] = useState([]);
  const [isLoadingAddModels, setIsLoadingAddModels] = useState(false);
  const [isLoadingAddVariants, setIsLoadingAddVariants] = useState(false);

  // Cascading Brand -> Model -> Variant States for Edit Lead Modal
  const [editModels, setEditModels] = useState([]);
  const [editVariants, setEditVariants] = useState([]);
  const [isLoadingEditModels, setIsLoadingEditModels] = useState(false);
  const [isLoadingEditVariants, setIsLoadingEditVariants] = useState(false);

  const [followUpForm, setFollowUpForm] = useState({
    customer: "",
    phone: "",
    outcome: "",
    type: "",
    follow_up_date: new Date().toISOString().split("T")[0],
    follow_up_time: getCurrentTimeHHMM(),
    next_follow_up_date: "",
    next_follow_up_time: "10:00",
    notes: "",
    request_discount: false,
    discount_amount: "",
    proposed_price: "",
    discount_reason: "",
  });

  // Form State for Adding New Lead
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    city: "",
    posting: "",
    state: "",
    birth_date: "",
    anniversary_date: "",
    vehicle_segment: "4 Wheeler", // "2 Wheeler" or "4 Wheeler"
    brand_id: "",
    model_id: "",
    variant_id: "",
    model_variant: "",
    priority: "", // "Hot", "Warm", "Cold"
    purchase_timeline: "Immediate (Within 7 Days)",
    variant_price: "",
    budget: "",
    source_id: "",
    status_id: "",
    status_name: "New",
    assigned_user_name: "",
  });
  const [isTriggeringWishes, setIsTriggeringWishes] = useState(false);

  // Helper to persist posting locally if backend migration is not yet deployed on live server
  const getLocalPostings = () => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(localStorage.getItem("csd_lead_postings_cache") || "{}");
    } catch {
      return {};
    }
  };

  const saveLocalPosting = (leadId, posting) => {
    if (typeof window === "undefined" || !leadId) return;
    try {
      const cur = getLocalPostings();
      if (posting) {
        cur[leadId] = String(posting).trim();
      } else {
        delete cur[leadId];
      }
      localStorage.setItem("csd_lead_postings_cache", JSON.stringify(cur));
    } catch (e) {
      console.error(e);
    }
  };

  // Dedicated API: Fetch Live KPI Metrics for Pipeline Stat Cards
  const fetchLeadStats = async (from = startDate, to = endDate) => {
    try {
      const params = {};
      if (from) params.start_date = from;
      if (to) params.end_date = to;
      const converted = getConvertedLeadIds();
      if (converted && converted.length > 0) {
        params.converted_lead_ids = converted.join(",");
      }
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.get(`${API_URL}/leads/stats`, { params, headers });
      if (res.data && res.data.status && res.data.data) {
        setPipelineStats(res.data.data);
      }
    } catch (e) {
      console.log("Error fetching lead stats:", e);
    }
  };

  // 2. Fetch Leads & Master Dropdowns from Laravel backend
  const fetchLeads = async (from = startDate, to = endDate, viewMode = recordView) => {
    setIsLoading(true);
    fetchLeadStats(from, to);
    try {
      const params = {};
      if (viewMode === "trash") {
        params.status = "deleted";
      }
      if (from) {
        params.start_date = from;
        params.from_date = from;
      }
      if (to) {
        params.end_date = to;
        params.to_date = to;
      }
      const response = await axios.get(`${API_URL}/leads`, { params });
      if (response.data && response.data.status) {
        const localPostings = getLocalPostings();
        const merged = (response.data.data || []).map((item) => ({
          ...item,
          posting:
            item.posting !== undefined && item.posting !== null && item.posting !== ""
              ? item.posting
              : localPostings[item.id] || "",
          home_town: item.home_town || item.city || "",
        }));
        setLeads(merged);
      }
    } catch (error) {
      console.log("Error fetching leads:", error);
      showToast("Unable to fetch leads from API.", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRestoreLead = async (id) => {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.post(`${API_URL}/leads/${id}/restore`, {}, { headers });
      if (res.data?.status) {
        showToast("Inquiry, follow-ups and quotations restored successfully!", "success");
        fetchLeads(startDate, endDate, recordView);
      } else {
        showToast(res.data?.message || "Failed to restore lead.", "error");
      }
    } catch (err) {
      console.error(err);
      showToast("An error occurred while restoring lead.", "error");
    }
  };

  const handlePermanentDelete = async () => {
    if (!permanentDeleteTarget) return;
    setIsDeletingPermanent(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.delete(`${API_URL}/leads/${permanentDeleteTarget.id}/force`, { headers });
      if (res.data?.status) {
        showToast("Inquiry and all associated records permanently deleted forever.", "success");
        setPermanentDeleteTarget(null);
        fetchLeads(startDate, endDate, recordView);
      } else {
        showToast(res.data?.message || "Failed to permanently delete lead.", "error");
      }
    } catch (err) {
      console.error(err);
      showToast("An error occurred while permanently deleting lead.", "error");
    } finally {
      setIsDeletingPermanent(false);
    }
  };

  const handleBulkRestore = async () => {
    if (selectedLeadIds.length === 0) return;
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.post(`${API_URL}/leads/bulk-restore`, { lead_ids: selectedLeadIds }, { headers });
      if (res.data?.status) {
        showToast(res.data?.message || `Restored ${selectedLeadIds.length} leads successfully!`, "success");
        setSelectedLeadIds([]);
        fetchLeads(startDate, endDate, recordView);
      } else {
        showToast(res.data?.message || "Failed to restore leads.", "error");
      }
    } catch (err) {
      console.error(err);
      showToast("An error occurred while restoring leads.", "error");
    }
  };

  const fetchMasterData = async () => {
    try {
      const [brandRes, sourceRes, statusRes, userRes] = await Promise.all([
        axios.get(`${API_URL}/brands?all=1`).catch(() => ({ data: { data: [] } })),
        axios.get(`${API_URL}/lead-sources`).catch(() => ({ data: { data: [] } })),
        axios.get(`${API_URL}/lead-statuses`).catch(() => ({ data: { data: [] } })),
        axios.get(`${API_URL}/users`).catch(() => ({ data: { data: [] } })),
      ]);

      if (brandRes.data?.data) setBrands(brandRes.data.data);
      if (sourceRes.data?.data) setSources(sourceRes.data.data);
      if (statusRes.data?.data) setStatuses(statusRes.data.data);
      if (userRes.data?.data) {
        const rawUsers = Array.isArray(userRes.data.data) ? userRes.data.data : [];
        const seen = new Set();
        const uniqueUsers = rawUsers.filter((u) => {
          const key = u.id ? `id_${u.id}` : `name_${u.name}_${u.role}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setUsersList(uniqueUsers);
      }
    } catch (error) {
      console.log("Error fetching master dropdowns:", error);
    }
  };

  // Run on page mount and when date filters change
  useEffect(() => {
    fetchLeads(startDate, endDate, recordView);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate, recordView]);

  useEffect(() => {
    fetchMasterData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cascading Brand -> Model -> Variant fetch functions for Add Modal
  const fetchAddModels = async (brandId) => {
    if (!brandId) {
      setAddModels([]);
      setAddVariants([]);
      return;
    }
    setIsLoadingAddModels(true);
    try {
      const res = await axios.get(`${API_URL}/models?brand_id=${brandId}&all=1`).catch(() => null);
      if (res && res.data && res.data.data) {
        setAddModels(res.data.data);
      } else {
        setAddModels([]);
      }
    } catch (e) {
      console.error(e);
      setAddModels([]);
    } finally {
      setIsLoadingAddModels(false);
    }
  };

  const fetchAddVariants = async (modelId) => {
    if (!modelId) {
      setAddVariants([]);
      return;
    }
    setIsLoadingAddVariants(true);
    try {
      const res = await axios.get(`${API_URL}/variants?model_id=${modelId}&all=1`).catch(() => null);
      if (res && res.data && res.data.data) {
        setAddVariants(res.data.data);
      } else {
        setAddVariants([]);
      }
    } catch (e) {
      console.error(e);
      setAddVariants([]);
    } finally {
      setIsLoadingAddVariants(false);
    }
  };

  // Cascading Brand -> Model -> Variant fetch functions for Edit Modal
  const fetchEditModels = async (brandId) => {
    if (!brandId) {
      setEditModels([]);
      setEditVariants([]);
      return;
    }
    setIsLoadingEditModels(true);
    try {
      const res = await axios.get(`${API_URL}/models?brand_id=${brandId}&all=1`).catch(() => null);
      if (res && res.data && res.data.data) {
        setEditModels(res.data.data);
      } else {
        setEditModels([]);
      }
    } catch (e) {
      console.error(e);
      setEditModels([]);
    } finally {
      setIsLoadingEditModels(false);
    }
  };

  const fetchEditVariants = async (modelId) => {
    if (!modelId) {
      setEditVariants([]);
      return;
    }
    setIsLoadingEditVariants(true);
    try {
      const res = await axios.get(`${API_URL}/variants?model_id=${modelId}&all=1`).catch(() => null);
      if (res && res.data && res.data.data) {
        setEditVariants(res.data.data);
      } else {
        setEditVariants([]);
      }
    } catch (e) {
      console.error(e);
      setEditVariants([]);
    } finally {
      setIsLoadingEditVariants(false);
    }
  };

  // Check Duplicate Phone via Backend API 
  const checkDuplicatePhone = async (cleanPhone) => {
    if (!cleanPhone || cleanPhone.length !== 10) return null;
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.get(`${API_URL}/leads/check-phone`, {
        params: { phone: cleanPhone },
        headers,
      });
      if (res.data?.exists && res.data?.data) {
        return res.data.data;
      }
      return null;
    } catch (err) {
      console.error("Duplicate phone check error:", err);
      return null;
    }
  };

  // Submit helper so both normal submit and Duplicate "Yes" confirm share the same creation flow
  const createLeadRecord = async (cleanPhone) => {
    const computedModelVariant = formData.model_variant || (
      addModels.find((m) => String(m.id) === String(formData.model_id))?.name || "General Inquiry"
    );

    const selectedUser = formData.assigned_user_name
      ? usersList.find(
        (u) => `${u.name} (${u.role || "Executive"})` === formData.assigned_user_name || u.name === formData.assigned_user_name
      )
      : null;

    setIsSubmitting(true);
    try {
      const assignedToId = isSalesExecutive
        ? currentUser?.id || null
        : (selectedUser ? selectedUser.id : null);
      const assignedName = isSalesExecutive
        ? (currentUser?.name || "")
        : (formData.assigned_user_name ? (selectedUser ? selectedUser.name : formData.assigned_user_name) : "");

      const response = await axios.post(`${API_URL}/leads`, {
        name: formData.name.trim(),
        email: formData.email.trim(),
        phone: cleanPhone,
        city: formData.city.trim(),
        home_town: formData.city.trim(),
        posting: formData.posting ? formData.posting.trim() : null,
        state: formData.state.trim(),
        birth_date: formData.birth_date || null,
        anniversary_date: formData.anniversary_date || null,
        vehicle_segment: formData.vehicle_segment,
        brand_id: formData.brand_id || null,
        model_id: formData.model_id || null,
        variant_id: formData.variant_id || null,
        model_variant: computedModelVariant.trim(),
        priority: formData.priority,
        purchase_timeline: formData.purchase_timeline,
        budget: formData.budget ? parseFloat(formData.budget) : null,
        total_deal_amount: formData.budget ? parseFloat(formData.budget) : null,
        source_id: formData.source_id || null,
        status_id: formData.status_id || null,
        status_name: formData.status_name || "New",
        assigned_to: assignedToId,
        assigned_user_name: assignedName,
      });

      if (response.data && response.data.status) {
        const newLeadId = response.data.data?.id || response.data.id;
        if (newLeadId && formData.posting) {
          saveLocalPosting(newLeadId, formData.posting);
        }
        showToast(response.data.message || "Inquiry created successfully!", "success");
        setFormData({
          name: "",
          email: "",
          phone: "",
          city: "",
          posting: "",
          state: "",
          birth_date: "",
          anniversary_date: "",
          vehicle_segment: "4 Wheeler",
          brand_id: "",
          model_id: "",
          variant_id: "",
          model_variant: "",
          priority: "",
          purchase_timeline: "Immediate (Within 7 Days)",
          variant_price: "",
          budget: "",
          source_id: "",
          status_id: "",
          status_name: "New",
          assigned_user_name: isSalesExecutive ? selfAssignLabel : "",
        });
        setAddModels([]);
        setAddVariants([]);
        setDuplicateLeadInfo(null);
        setConfirmedDuplicatePhone("");
        setPendingDuplicateSubmit(false);
        setShowAddModal(false);
        fetchLeads(); // Refresh list
      } else {
        showToast(response.data?.message || "Failed to create customer lead.", "error");
      }
    } catch (error) {
      console.log("Create Error:", error);
      showToast(extractApiErrorMessage(error, "Failed to create customer lead."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 3. Create (Store) Lead
  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      showToast("Please enter customer name.", "error");
      return;
    }
    const cleanPhone = formData.phone ? formData.phone.trim().replace(/\D/g, "") : "";
    if (!cleanPhone) {
      showToast("Please enter phone number.", "error");
      return;
    }
    if (cleanPhone.length !== 10) {
      showToast("Phone number must be exactly 10 digits.", "error");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      showToast("Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.", "error");
      return;
    }
    if (!formData.vehicle_segment) {
      showToast("Please select Vehicle Segment.", "error");
      return;
    }
    if (!formData.model_variant && !formData.model_id) {
      showToast("Please select or enter desired variant/model.", "error");
      return;
    }
    if (!formData.priority) {
      showToast("Please select Inquiry Priority / Temperature.", "error");
      return;
    }
    if (!isSalesExecutive && !formData.assigned_user_name) {
      showToast("Please select Assigned Executive.", "error");
      return;
    }

    if (confirmedDuplicatePhone !== cleanPhone) {
      const existing = await checkDuplicatePhone(cleanPhone);
      if (existing) {
        setPendingDuplicateSubmit(true);
        setDuplicateLeadInfo(existing);
        return;
      }
    }

    await createLeadRecord(cleanPhone);
  };

  // 4. Update (Edit) Lead
  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editLead.name.trim()) {
      showToast("Please enter customer name.", "error");
      return;
    }
    const cleanEditPhone = editLead.phone ? String(editLead.phone).trim().replace(/\D/g, "") : "";
    if (!cleanEditPhone) {
      showToast("Please enter phone number.", "error");
      return;
    }
    if (cleanEditPhone.length !== 10) {
      showToast("Phone number must be exactly 10 digits.", "error");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanEditPhone)) {
      showToast("Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.", "error");
      return;
    }
    if (!editLead.model_variant && !editLead.model_id) {
      showToast("Please enter desired variant/model.", "error");
      return;
    }

    const computedModelVariant = editLead.model_variant || (
      editModels.find((m) => String(m.id) === String(editLead.model_id))?.name || "General Inquiry"
    );

    const selectedEditUser = editLead.assigned_user_name
      ? usersList.find(
        (u) =>
          `${u.name} (${u.role || "Executive"})` === editLead.assigned_user_name ||
          u.name === editLead.assigned_user_name
      )
      : null;

    setIsSubmitting(true);
    try {
      const response = await axios.put(`${API_URL}/leads/${editLead.id}`, {
        name: editLead.name.trim(),
        email: editLead.email ? editLead.email.trim() : "",
        phone: cleanEditPhone,
        city: editLead.city ? editLead.city.trim() : "",
        home_town: editLead.city ? editLead.city.trim() : "",
        posting: editLead.posting ? editLead.posting.trim() : "",
        state: editLead.state ? editLead.state.trim() : "",
        birth_date: editLead.birth_date || null,
        anniversary_date: editLead.anniversary_date || null,
        vehicle_segment: editLead.vehicle_segment || "4 Wheeler",
        brand_id: editLead.brand_id || null,
        model_id: editLead.model_id || null,
        variant_id: editLead.variant_id || null,
        model_variant: computedModelVariant.trim(),
        priority: editLead.priority || "Hot",
        purchase_timeline: editLead.purchase_timeline,
        budget: editLead.budget ? parseFloat(editLead.budget) : null,
        source_id: editLead.source_id || null,
        status_id: editLead.status_id || null,
        status_name: editLead.status_name || "New",
        assigned_to: selectedEditUser ? selectedEditUser.id : (editLead.assigned_to || null),
        assigned_user_name: selectedEditUser ? selectedEditUser.name : editLead.assigned_user_name,
      });

      if (response.data && response.data.status) {
        if (editLead?.id && editLead.posting) {
          saveLocalPosting(editLead.id, editLead.posting);
        }
        showToast(response.data.message || "Inquiry updated successfully!", "success");
        setEditLead(null);
        fetchLeads(); // Refresh list
      } else {
        showToast(response.data?.message || "Failed to update lead.", "error");
      }
    } catch (error) {
      console.log("Update Error:", error);
      showToast(extractApiErrorMessage(error, "Failed to update lead."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 5. Delete Inquiry
  const handleDeleteSubmit = async () => {
    if (!deleteTarget) return;

    try {
      const response = await axios.delete(`${API_URL}/leads/${deleteTarget.id}`);
      if (response.data && response.data.status) {
        showToast(response.data.message || "Inquiry deleted successfully!", "success");
        setDeleteTarget(null);
        fetchLeads(); // Refresh list
      } else {
        showToast(response.data?.message || "Failed to delete lead.", "error");
      }
    } catch (error) {
      console.log("Delete Error:", error);
      const msg = error.response?.data?.message || "Failed to delete lead.";
      showToast(msg, "error");
    }
  };

  // 6. Trigger Birthday & Anniversary Greetings Automation on Demand
  const handleTriggerGreetings = async () => {
    setIsTriggeringWishes(true);
    try {
      showToast("Running Birthday & Anniversary wishes automation...", "info");
      let res;
      try {
        res = await axios.get(`${API_URL}/leads/send-greetings-now`);
      } catch {
        res = await axios.post(`${API_URL}/leads/send-greetings-now`);
      }
      if (res.data && res.data.status) {
        showToast(res.data.message || "Greetings sent successfully!", "success");
        fetchLeads();
      }
    } catch (err) {
      console.error("Trigger greetings error:", err);
      showToast(err.response?.data?.message || "Failed to trigger greetings.", "error");
    } finally {
      setIsTriggeringWishes(false);
    }
  };

  // Sync converted lead IDs and close action menu on outside click
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConvertedLeadIds(getConvertedLeadIds());
    const handleConv = () => setConvertedLeadIds(getConvertedLeadIds());
    window.addEventListener("csd_leads_converted_updated", handleConv);
    return () => window.removeEventListener("csd_leads_converted_updated", handleConv);
  }, []);

  useEffect(() => {
    const handleOutsideClick = () => setActiveActionMenuId(null);
    if (activeActionMenuId) {
      window.addEventListener("click", handleOutsideClick);
      return () => window.removeEventListener("click", handleOutsideClick);
    }
  }, [activeActionMenuId]);

  useEffect(() => {
    const handleOutsideBulkClick = () => {
      setOpenStatusDropdown(false);
      setOpenPriorityDropdown(false);
    };
    if (openStatusDropdown || openPriorityDropdown) {
      window.addEventListener("click", handleOutsideBulkClick);
      return () => window.removeEventListener("click", handleOutsideBulkClick);
    }
  }, [openStatusDropdown, openPriorityDropdown]);

  // Active leads in pipeline
  const activeLeads = useMemo(() => {
    return leads;
  }, [leads]);

  // Filter leads based on user selection (excluding converted deals)
  const filteredLeads = useMemo(() => {
    return activeLeads.filter((item) => {
      const matchesSearch =
        item.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.phone?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.model_variant?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.city?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.home_town?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.posting?.toLowerCase().includes(searchTerm.toLowerCase());

      if (recordView === "trash") {
        return matchesSearch;
      }

      const matchesPriority = !priorityFilter || item.priority === priorityFilter;
      const matchesSegment = !segmentFilter || item.vehicle_segment === segmentFilter;
      const matchesStatus = !statusFilter || (() => {
        const cur = (item.status_name || item.status?.name || "New").toLowerCase();
        const filt = statusFilter.toLowerCase();
        if (filt === "working") {
          return (
            !cur.includes("booking") &&
            !cur.includes("deal") &&
            !cur.includes("won") &&
            !cur.includes("delivered") &&
            !cur.includes("drop") &&
            !cur.includes("lost")
          );
        }
        if (filt === "new") return cur === "new";
        if (filt.includes("follow")) {
          if (cur.includes("quotation") || cur.includes("quote")) return false;
          if (cur.includes("deal") || cur.includes("booking") || cur.includes("won")) return false;
          if (cur.includes("drop")) return false;
          if (cur.includes("lost")) return false;
          return cur.includes("follow") || cur.includes("discount");
        }
        if (filt.includes("quotation") || filt.includes("quote")) return cur.includes("quotation") || cur.includes("quote");
        if (filt.includes("deal") || filt.includes("booking") || filt.includes("won")) return cur.includes("deal") || cur.includes("booking") || cur.includes("won");
        if (filt.includes("drop") || filt.includes("lost")) return cur.includes("drop") || cur.includes("lost");
        return cur === filt;
      })();

      // Filter by Created Date (created_at)
      const matchesDate = (() => {
        if (!startDate && !endDate) return true;
        if (!item.created_at) return false;
        try {
          const itemDate = new Date(item.created_at).toISOString().split("T")[0];
          if (startDate && itemDate < startDate) return false;
          if (endDate && itemDate > endDate) return false;
          return true;
        } catch {
          const itemDateStr = String(item.created_at).slice(0, 10);
          if (startDate && itemDateStr < startDate) return false;
          if (endDate && itemDateStr > endDate) return false;
          return true;
        }
      })();

      return matchesSearch && matchesPriority && matchesSegment && matchesStatus && matchesDate;
    });
  }, [activeLeads, searchTerm, priorityFilter, segmentFilter, statusFilter, startDate, endDate, recordView]);

  // Reset to first page when any filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, priorityFilter, segmentFilter, statusFilter, startDate, endDate]);

  // Paginated leads for table
  const totalItems = filteredLeads.length;
  const lastPage = Math.max(1, Math.ceil(totalItems / perPage));
  const paginatedLeads = filteredLeads.slice((currentPage - 1) * perPage, currentPage * perPage);

  // Selection calculations
  const isAllSelected =
    filteredLeads.length > 0 &&
    filteredLeads.every((item) => selectedLeadIds.includes(item.id));
  const isSomeSelected =
    filteredLeads.some((item) => selectedLeadIds.includes(item.id)) && !isAllSelected;

  const handleSelectAll = () => {
    if (isAllSelected) {
      const filteredIds = new Set(filteredLeads.map((l) => l.id));
      setSelectedLeadIds((prev) => prev.filter((id) => !filteredIds.has(id)));
    } else {
      const newSelected = new Set(selectedLeadIds);
      filteredLeads.forEach((l) => newSelected.add(l.id));
      setSelectedLeadIds(Array.from(newSelected));
    }
  };

  const handleSelectRow = (id) => {
    setSelectedLeadIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleClearSelection = () => {
    setSelectedLeadIds([]);
    setOpenStatusDropdown(false);
    setOpenPriorityDropdown(false);
  };

  // Bulk Operations Handlers
  const handleBulkStatusUpdate = async (statusId, statusName) => {
    if (selectedLeadIds.length === 0) return;
    setIsSubmitting(true);
    setOpenStatusDropdown(false);
    try {
      const response = await axios.post(`${API_URL}/leads/bulk-status`, {
        ids: selectedLeadIds,
        status_id: statusId,
        status_name: statusName,
      });
      if (response.data && response.data.status) {
        showToast(response.data.message || `Updated status to "${statusName}"!`, "success");
        setSelectedLeadIds([]);
        fetchLeads();
      }
    } catch (error) {
      console.log("Bulk status error:", error);
      try {
        await Promise.all(
          selectedLeadIds.map((id) => {
            const lead = leads.find((l) => l.id === id);
            if (!lead) return Promise.resolve();
            return axios.put(`${API_URL}/leads/${id}`, {
              name: lead.name,
              phone: lead.phone,
              email: lead.email || "",
              city: lead.city || "",
              state: lead.state || "",
              vehicle_segment: lead.vehicle_segment || "4 Wheeler",
              brand_id: lead.brand_id || null,
              model_variant: lead.model_variant,
              priority: lead.priority || "Hot",
              purchase_timeline: lead.purchase_timeline,
              source_id: lead.source_id || null,
              status_id: statusId,
              status_name: statusName,
              assigned_user_name: lead.assigned_user_name,
            });
          })
        );
        showToast(`Updated status for ${selectedLeadIds.length} leads to "${statusName}"!`, "success");
        setSelectedLeadIds([]);
        fetchLeads();
      } catch (fallbackErr) {
        showToast("Failed to update status for selected leads.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBulkPriorityUpdate = async (priority) => {
    if (selectedLeadIds.length === 0) return;
    setIsSubmitting(true);
    setOpenPriorityDropdown(false);
    try {
      const response = await axios.post(`${API_URL}/leads/bulk-priority`, {
        ids: selectedLeadIds,
        priority: priority,
      });
      if (response.data && response.data.status) {
        showToast(response.data.message || `Set priority to ${priority}!`, "success");
        setSelectedLeadIds([]);
        fetchLeads();
      }
    } catch (error) {
      console.log("Bulk priority error:", error);
      try {
        await Promise.all(
          selectedLeadIds.map((id) => {
            const lead = leads.find((l) => l.id === id);
            if (!lead) return Promise.resolve();
            return axios.put(`${API_URL}/leads/${id}`, {
              name: lead.name,
              phone: lead.phone,
              email: lead.email || "",
              city: lead.city || "",
              state: lead.state || "",
              vehicle_segment: lead.vehicle_segment || "4 Wheeler",
              brand_id: lead.brand_id || null,
              model_variant: lead.model_variant,
              priority: priority,
              purchase_timeline: lead.purchase_timeline,
              source_id: lead.source_id || null,
              status_id: lead.status_id || null,
              assigned_user_name: lead.assigned_user_name,
            });
          })
        );
        showToast(`Set priority for ${selectedLeadIds.length} leads to "${priority}"!`, "success");
        setSelectedLeadIds([]);
        fetchLeads();
      } catch (fallbackErr) {
        showToast("Failed to update priority for selected leads.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSinglePriorityUpdate = async (leadId, priority) => {
    try {
      const response = await axios.post(`${API_URL}/leads/bulk-priority`, {
        ids: [leadId],
        priority: priority,
      });
      if (response.data && response.data.status) {
        showToast(`Inquiry priority updated to ${priority}!`, "success");
        fetchLeads();
        return;
      }
    } catch {
      try {
        const lead = leads.find((l) => l.id === leadId);
        if (!lead) return;
        await axios.put(`${API_URL}/leads/${leadId}`, {
          name: lead.name,
          phone: lead.phone,
          email: lead.email || "",
          city: lead.city || "",
          state: lead.state || "",
          vehicle_segment: lead.vehicle_segment || "4 Wheeler",
          brand_id: lead.brand_id || null,
          model_variant: lead.model_variant,
          priority: priority,
          purchase_timeline: lead.purchase_timeline,
          source_id: lead.source_id || null,
          status_id: lead.status_id || null,
          assigned_user_name: lead.assigned_user_name,
        });
        showToast(`Inquiry priority updated to ${priority}!`, "success");
        fetchLeads();
      } catch (e) {
        showToast("Failed to update priority.", "error");
      }
    }
  };

  const handleSingleStatusUpdate = async (leadId, statusId, statusName) => {
    try {
      const response = await axios.post(`${API_URL}/leads/bulk-status`, {
        ids: [leadId],
        status_id: statusId || null,
        status_name: statusName || null,
      });
      if (response.data && response.data.status) {
        showToast(`Inquiry status updated to ${statusName || "selected status"}!`, "success");
        fetchLeads();
        return;
      }
    } catch {
      try {
        const lead = leads.find((l) => l.id === leadId);
        if (!lead) return;
        await axios.put(`${API_URL}/leads/${leadId}`, {
          name: lead.name,
          phone: lead.phone,
          email: lead.email || "",
          city: lead.city || "",
          state: lead.state || "",
          vehicle_segment: lead.vehicle_segment || "4 Wheeler",
          brand_id: lead.brand_id || null,
          model_variant: lead.model_variant,
          priority: lead.priority || "Hot",
          purchase_timeline: lead.purchase_timeline,
          source_id: lead.source_id || null,
          status_id: statusId || null,
          assigned_user_name: lead.assigned_user_name,
        });
        showToast(`Inquiry status updated to ${statusName || "selected status"}!`, "success");
        fetchLeads();
      } catch (e) {
        showToast("Failed to update status.", "error");
      }
    }
  };

  const handleOpenFollowUpModal = (lead) => {
    setFollowUpTarget(lead);
    const today = new Date().toISOString().split("T")[0];
    const nowTime = getCurrentTimeHHMM();

    // Default next follow-up date 3 days later
    const nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + 3);
    const nextDateStr = nextDate.toISOString().split("T")[0];

    const existingDisc = discountApprovalApi.getLeadApprovalStatus(lead.id);

    setFollowUpForm({
      customer: lead.name || "",
      phone: lead.phone || "",
      outcome: "",
      type: "",
      follow_up_date: today,
      follow_up_time: nowTime,
      next_follow_up_date: nextDateStr,
      next_follow_up_time: "10:00",
      notes: "",
      request_discount: false,
      discount_amount: existingDisc ? String(existingDisc.discount_amount || "") : "",
      proposed_price: existingDisc ? String(existingDisc.proposed_price || "") : "",
      discount_reason: existingDisc ? existingDisc.reason || "" : "",
    });
    setFollowUpRecordingFile(null);
    setShowFollowUpModal(true);
  };

  const handleFollowUpSubmit = async (e) => {
    e.preventDefault();
    if (!followUpTarget) return;
    if (!followUpForm.outcome) {
      showToast("Please select Status.", "error");
      return;
    }
    if (!followUpForm.notes || !followUpForm.notes.trim()) {
      showToast("Please enter Call Notes & Conversation Summary.", "error");
      return;
    }
    const todayDate = getTodayDate();
    const nowTime = getCurrentTimeHHMM();
    const followUpDateVal = followUpForm.follow_up_date || todayDate;
    const followUpTimeVal = toTimeInputValue(followUpForm.follow_up_time, nowTime);

    if (followUpDateVal < todayDate) {
      showToast("Follow Up Date cannot be in the past.", "error");
      return;
    }
    if (followUpDateVal === todayDate && followUpTimeVal < nowTime) {
      showToast("Follow Up Time cannot be in the past for today's date.", "error");
      return;
    }

    const minNextFollowUpDate =
      followUpDateVal > todayDate ? followUpDateVal : todayDate;
    if (followUpForm.next_follow_up_date && followUpForm.next_follow_up_date < minNextFollowUpDate) {
      showToast("Next Follow Up Date cannot be earlier than Follow Up Date or today.", "error");
      return;
    }
    if (followUpForm.next_follow_up_date) {
      const nextTimeVal = toTimeInputValue(followUpForm.next_follow_up_time, nowTime);
      if (followUpForm.next_follow_up_date === todayDate && nextTimeVal < nowTime) {
        showToast("Next Follow Up Time cannot be in the past for today's date.", "error");
        return;
      }
      if (followUpForm.next_follow_up_date === followUpDateVal && nextTimeVal < followUpTimeVal) {
        showToast("Next Follow Up Time cannot be earlier than Follow Up Time.", "error");
        return;
      }
    }
    setIsSubmittingFollowUp(true);

    try {
      const payload = {
        lead_id: followUpTarget.id,
        follow_up_date: followUpForm.follow_up_date || new Date().toISOString().split("T")[0],
        follow_up_time: followUpForm.follow_up_time || getCurrentTimeHHMM(),
        notes: followUpForm.notes || "",
        next_follow_up_date: followUpForm.next_follow_up_date || null,
        next_follow_up_time: followUpForm.next_follow_up_time || "10:00",
        status: followUpForm.outcome,
        lead_status_name: "Follow-up",
      };

      const response = await axios.post(`${API_URL}/follow-ups`, payload);

      if (response?.data?.status === false) {
        showToast(response.data.message || "Failed to record follow-up interaction.", "error");
        return;
      }

      const savedFollowUpId = response?.data?.data?.id || null;
      const canAttachRecording = followUpRecordingFile && isRecordingEligibleStatus(followUpForm.outcome);
      if (canAttachRecording) {
        try {
          await callRecordingApi.uploadFollowUpRecording({
            file: followUpRecordingFile,
            lead_id: followUpTarget.id,
            follow_up_id: savedFollowUpId,
            recording_date: payload.follow_up_date,
            call_time: payload.follow_up_time,
            phone_number: followUpForm.phone || followUpTarget.phone || "",
            notes: payload.notes,
          });
        } catch (recErr) {
          console.error("Recording upload error:", recErr);
          showToast(extractApiErrorMessage(recErr, "Follow-up saved, but recording upload failed."), "warning");
        }
      }

      showToast(
        canAttachRecording
          ? "Follow-up & call recording saved successfully!"
          : (response?.data?.message || "Follow-up recorded successfully!"),
        "success"
      );
      setFollowUpRecordingFile(null);
      setShowFollowUpModal(false);
      fetchLeads();
    } catch (error) {
      console.error("Follow-up error:", error);
      showToast(extractApiErrorMessage(error, "Failed to record follow-up interaction."), "error");
    } finally {
      setIsSubmittingFollowUp(false);
    }
  };

  const handleOpenViewLead = async (lead) => {
    setViewLead(lead);
    setLeadAssignmentHistory([]);
    setLeadFollowUpHistory([]);
    setLeadQuotationsHistory([]);
    setIsLoadingHistory(true);
    setIsLoadingFollowUps(true);
    setIsLoadingLeadQuotations(true);
    try {
      const [assignRes, followUpRes, quotRes] = await Promise.all([
        axios.get(`${API_URL}/leads/${lead.id}/assignments`).catch(() => ({ data: { data: [] } })),
        axios.get(`${API_URL}/leads/${lead.id}/follow-ups`).catch(() => ({ data: { data: [] } })),
        axios.get(`${API_URL}/quotations?lead_id=${lead.id}`).catch(() => ({ data: { data: [] } })),
      ]);
      if (assignRes.data && assignRes.data.status) {
        setLeadAssignmentHistory(assignRes.data.data || []);
      }
      if (followUpRes.data && followUpRes.data.status) {
        setLeadFollowUpHistory(followUpRes.data.data || []);
      }
      if (quotRes.data) {
        setLeadQuotationsHistory(Array.isArray(quotRes.data.data) ? quotRes.data.data : Array.isArray(quotRes.data) ? quotRes.data : []);
      }
    } catch (err) {
      console.log("Error fetching lead history:", err);
    } finally {
      setIsLoadingHistory(false);
      setIsLoadingFollowUps(false);
      setIsLoadingLeadQuotations(false);
    }
  };

  const handleBulkAssignSubmit = async () => {
    if (selectedLeadIds.length === 0 || !bulkAssignUser) return;
    setIsSubmitting(true);
    try {
      const selectedUserObj = usersList.find((u) => String(u.id) === String(bulkAssignUser) || u.name === bulkAssignUser);
      const userName = selectedUserObj ? selectedUserObj.name : bulkAssignUser;
      const userId = selectedUserObj ? selectedUserObj.id : (isFinite(bulkAssignUser) ? Number(bulkAssignUser) : null);

      const response = await axios.post(`${API_URL}/leads/bulk-assign`, {
        ids: selectedLeadIds,
        assigned_to: userId,
        assigned_user_name: userName,
      });
      if (response.data && response.data.status) {
        showToast(response.data.message || `Assigned to ${userName}!`, "success");
        setShowBulkAssignModal(false);
        setBulkAssignUser("");
        setSelectedLeadIds([]);
        fetchLeads();
      }
    } catch (error) {
      console.log("Bulk assign error:", error);
      try {
        const selectedUserObj = usersList.find((u) => String(u.id) === String(bulkAssignUser) || u.name === bulkAssignUser);
        const userName = selectedUserObj ? selectedUserObj.name : bulkAssignUser;
        const userId = selectedUserObj ? selectedUserObj.id : (isFinite(bulkAssignUser) ? Number(bulkAssignUser) : null);

        await Promise.all(
          selectedLeadIds.map((id) => {
            const lead = leads.find((l) => l.id === id);
            if (!lead) return Promise.resolve();
            return axios.put(`${API_URL}/leads/${id}`, {
              name: lead.name,
              phone: lead.phone,
              email: lead.email || "",
              city: lead.city || "",
              state: lead.state || "",
              vehicle_segment: lead.vehicle_segment || "4 Wheeler",
              brand_id: lead.brand_id || null,
              model_variant: lead.model_variant,
              priority: lead.priority || "Hot",
              purchase_timeline: lead.purchase_timeline,
              source_id: lead.source_id || null,
              status_id: lead.status_id || null,
              assigned_to: userId,
              assigned_user_name: userName,
            });
          })
        );
        showToast(`Assigned ${selectedLeadIds.length} leads to "${userName}"!`, "success");
        setShowBulkAssignModal(false);
        setBulkAssignUser("");
        setSelectedLeadIds([]);
        fetchLeads();
      } catch (fallbackErr) {
        showToast("Failed to assign selected leads.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBulkDeleteSubmit = async () => {
    if (selectedLeadIds.length === 0) return;
    setIsSubmitting(true);
    try {
      const response = await axios.post(`${API_URL}/leads/bulk-delete`, {
        ids: selectedLeadIds,
      });
      if (response.data && response.data.status) {
        showToast(response.data.message || `Deleted ${selectedLeadIds.length} leads!`, "success");
        setShowBulkDeleteModal(false);
        setSelectedLeadIds([]);
        fetchLeads();
      }
    } catch (error) {
      console.log("Bulk delete error:", error);
      try {
        await Promise.all(
          selectedLeadIds.map((id) => axios.delete(`${API_URL}/leads/${id}`))
        );
        showToast(`Deleted ${selectedLeadIds.length} leads!`, "success");
        setShowBulkDeleteModal(false);
        setSelectedLeadIds([]);
        fetchLeads();
      } catch (fallbackErr) {
        showToast("Failed to delete selected leads.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportCSV = (exportSelectedOnly = false) => {
    if (isSalesManager) {
      showToast("You do not have permission to export leads.", "error");
      return;
    }
    const list = exportSelectedOnly
      ? leads.filter((l) => selectedLeadIds.includes(l.id))
      : filteredLeads;

    if (list.length === 0) {
      showToast("No leads available to export.", "warning");
      return;
    }

    const headers = [
      "ID",
      "Customer Name",
      "Phone",
      "Email",
      "Home Town",
      "Posting",
      "State",
      "Vehicle Segment",
      "Brand",
      "Model Variant",
      "Priority",
      "Purchase Timeline",
      "Source",
      "Status",
      "Assign To",
      "Assign By",
      "Created At",
    ];

    const csvRows = [
      headers.join(","),
      ...list.map((item) =>
        [
          item.id || "",
          `"${(item.name || "").replace(/"/g, '""')}"`,
          `"${(item.phone || "").replace(/"/g, '""')}"`,
          `"${(item.email || "").replace(/"/g, '""')}"`,
          `"${(item.city || item.home_town || "").replace(/"/g, '""')}"`,
          `"${(item.posting || "").replace(/"/g, '""')}"`,
          `"${(item.state || "").replace(/"/g, '""')}"`,
          `"${(item.vehicle_segment || "").replace(/"/g, '""')}"`,
          `"${(item.brand?.name || item.brand_name || "").replace(/"/g, '""')}"`,
          `"${(item.model_variant || "").replace(/"/g, '""')}"`,
          `"${(item.priority || "").replace(/"/g, '""')}"`,
          `"${(item.purchase_timeline || "").replace(/"/g, '""')}"`,
          `"${(item.source?.title || item.source_name || "Direct").replace(/"/g, '""')}"`,
          `"${(item.status?.name || item.status_name || "New").replace(/"/g, '""')}"`,
          `"${(item.assigned_to_display || item.assigned_user?.name || item.assigned_user_name || "-").replace(/"/g, '""')}"`,
          `"${(item.assigned_by_display || item.assigned_by_user?.name || "-").replace(/"/g, '""')}"`,
          `"${(item.created_at || "").replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ].join("\n");

    const blob = new Blob([csvRows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      exportSelectedOnly
        ? `selected_leads_${new Date().toISOString().slice(0, 10)}.csv`
        : `all_leads_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast(
      `Exported ${list.length} ${exportSelectedOnly ? "selected " : ""}leads to CSV!`,
      "success"
    );

    // Notify backend to record export activity log
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      axios.post(`${API_URL}/leads/log-export`, {
        count: list.length,
        type: exportSelectedOnly ? "selected" : "all",
      }, { headers }).catch(() => { });
    } catch { }
  };

  // Extract executive names list for assignment
  const defaultExecutives = [
    "David Miller (Sales Executive)",
    "Alexander Vance (Sales Director)",
    "Rajesh Kumar (Sales Executive)",
  ];
  const userExecList = Array.from(
    new Set(
      usersList
        .filter((u) => (u.status === "Active" || !u.status) && u.name)
        .map((u) => `${u.name} (${u.role || "Executive"})`)
    )
  );
  const executiveOptions = Array.from(
    new Set(userExecList.length > 0 ? userExecList : defaultExecutives)
  );

  return (
    <AdminLayout>
      <div className="page-body">
        {/* Page Breadcrumbs & Header Actions */}
        <div className="page-header-wrapper">
          <div>
            <ul className="breadcrumb-custom">
              <li className="breadcrumb-item">
                <Link href="/admin/dashboard">Home</Link>
              </li>
              <li className="breadcrumb-item active">Inquiries Pipeline</li>
            </ul>
            <h1 className="page-title mt-1">Inquiries & Prospects Pipeline</h1>
          </div>

          <div className="page-header-actions d-flex align-items-center gap-1 flex-wrap">
            {isSuperAdmin && (
              <button
                className={`btn btn-sm ${recordView === "trash" ? "btn-danger text-white shadow-sm" : "btn-outline-custom"}`}
                onClick={() => {
                  const next = recordView === "trash" ? "active" : "trash";
                  setRecordView(next);
                  setSelectedLeadIds([]);
                }}
                title={recordView === "trash" ? "Back to Active Inquiries" : "View Deleted Records Archive"}
              >
                <i className={`bi ${recordView === "trash" ? "bi-arrow-left" : "bi-trash text-danger"}`}></i>
                <span>{recordView === "trash" ? "Active Inquiries" : "Trash"}</span>
              </button>
            )}
            {/* {can("lead.send_wishes") && <button
              className="btn btn-outline-custom d-flex align-items-center gap-1"
              style={{ color: "#f43f5e", borderColor: "rgba(244, 63, 94, 0.4)" }}
              onClick={handleTriggerGreetings}
              disabled={isTriggeringWishes}
              title="Dispatch automated Birthday & Anniversary greetings scheduled for today"
            >
              <i className="bi bi-gift-fill"></i>
              <span>{isTriggeringWishes ? "Sending..." : "Send Today's Wishes"}</span>
            </button>} */}

            {recordView !== "trash" && (
              <>
                <Link href="/admin/follow-up" className="btn btn-sm btn-outline-custom">
                  <i className="bi bi-telephone-outbound-fill text-warning"></i>
                  <span>Follow-Ups Hub</span>
                </Link>

                {can("lead.send_quotation") && <Link href="/admin/quotation" className="btn btn-sm btn-outline-custom">
                  <i className="bi bi-file-earmark-spreadsheet-fill text-primary"></i>
                  <span>Send Quotation</span>
                </Link>}

                {isSuperAdmin && <button
                  className="btn btn-sm btn-outline-custom"
                  onClick={() => handleExportCSV(false)}
                  title="Download entire leads database as CSV"
                >
                  <i className="bi bi-file-earmark-arrow-down"></i>
                  <span>Export CSV</span>
                </button>}

                {!isAccountantUser && (
                  <Link
                    href="/admin/lead-dates"
                    className="btn btn-sm btn-outline-custom d-flex align-items-center gap-1"
                    title="Quickly edit Birth and Anniversary dates directly"
                  >
                    <i className="bi bi-calendar-heart text-danger"></i>
                    <span>Manage Dates</span>
                  </Link>
                )}

                {isSuperAdmin && (
                  <button
                    className="btn btn-sm btn-outline-custom d-flex align-items-center gap-1"
                    onClick={() => setShowImportModal(true)}
                    title="Import leads from CSV/Excel file"
                  >
                    <i className="bi bi-file-earmark-arrow-up text-success"></i>
                    <span>Import Inquiries</span>
                  </button>
                )}

                {can("lead.create") && <button
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    setDuplicateLeadInfo(null);
                    setConfirmedDuplicatePhone("");
                    setPendingDuplicateSubmit(false);
                    setFormData({
                      name: "",
                      email: "",
                      phone: "",
                      city: "",
                      posting: "",
                      state: "",
                      birth_date: "",
                      anniversary_date: "",
                      vehicle_segment: "4 Wheeler",
                      brand_id: "",
                      model_id: "",
                      variant_id: "",
                      model_variant: "",
                      priority: "",
                      purchase_timeline: "Immediate (Within 7 Days)",
                      variant_price: "",
                      budget: "",
                      source_id: "",
                      status_id: statuses[0]?.id || "",
                      status_name: "New",
                      assigned_user_name: isSalesExecutive ? selfAssignLabel : "",
                    });
                    setShowAddModal(true);
                  }}
                >
                  <i className="bi bi-plus-circle"></i>
                  <span>Add Customer Inquiry</span>
                </button>}
              </>
            )}
          </div>
        </div>

        {/* KPI Stat Cards */}
        <div className="row row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-xl-4 g-3 mb-4">
          <div className="col">
            <div className="card stat-card h-100">
              <div className="stat-card-header">
                <span className="stat-card-title">Open Inquiries</span>
                <div className="stat-icon-box info">
                  <i className="bi bi-layers"></i>
                </div>
              </div>
              <div className="stat-card-value">
                {activeLeads.length > 0
                  ? activeLeads.filter((l) => {
                    const s = String(l.status_name || l.status?.name || "New").toLowerCase();
                    return (
                      !s.includes("booking") &&
                      !s.includes("deal") &&
                      !s.includes("won") &&
                      !s.includes("delivered") &&
                      !s.includes("drop") &&
                      !s.includes("lost")
                    );
                  }).length
                  : (pipelineStats.working_leads ?? 0)}{" "}
                Inquiries
              </div>
              <span className="text-info small fw-semibold">New, Follow-Up &amp; Quoted</span>
            </div>
          </div>

          <div className="col">
            <div className="card stat-card h-100">
              <div className="stat-card-header">
                <span className="stat-card-title">Hot Inquiries</span>
                <div className="stat-icon-box danger">
                  <i className="bi bi-fire"></i>
                </div>
              </div>
              <div className="stat-card-value">
                {activeLeads.length > 0
                  ? activeLeads.filter((l) => String(l.priority).toLowerCase() === "hot").length
                  : (pipelineStats.hot_inquiries ?? 0)} Hot
              </div>
              <span className="text-danger small fw-semibold">Immediate Buying Interest</span>
            </div>
          </div>

          <div className="col">
            <div className="card stat-card h-100">
              <div className="stat-card-header">
                <span className="stat-card-title">4W Vehicles Inquired</span>
                <div className="stat-icon-box success">
                  <i className="bi bi-car-front-fill"></i>
                </div>
              </div>
              <div className="stat-card-value">
                {activeLeads.length > 0
                  ? activeLeads.filter((l) => {
                    const seg = String(l.vehicle_segment || "").toLowerCase();
                    return seg === "4 wheeler" || seg === "4w" || seg.includes("4");
                  }).length
                  : (pipelineStats.four_wheeler_inquiries ?? 0)} Inquiries
              </div>
              <span className="text-success small fw-semibold">Cars & SUVs Inquiries</span>
            </div>
          </div>

          <div className="col">
            <div className="card stat-card h-100">
              <div className="stat-card-header">
                <span className="stat-card-title">Selected Inquiries</span>
                <div className="stat-icon-box info">
                  <i className="bi bi-check-all"></i>
                </div>
              </div>
              <div className="stat-card-value">{selectedLeadIds.length} Selected</div>
              <span className="text-info small fw-semibold">
                {selectedLeadIds.length > 0 ? "Batch Actions Active" : "Click table checkboxes"}
              </span>
            </div>
          </div>
        </div>

        {/* ------------------------------------------------------------------
            FLOATING / DOCKED BULK ACTIONS BAR (Visible when leads are selected)
            ------------------------------------------------------------------ */}
        {selectedLeadIds.length > 0 && (
          <div className="bulk-actions-bar">
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-check-circle-fill text-warning fs-5"></i>
                <span className="text-white fw-bold">
                  <span className="badge bg-warning text-dark px-2 py-1 me-1 fs-6">
                    {selectedLeadIds.length}
                  </span>
                  {selectedLeadIds.length === 1 ? "Inquiry" : "Inquiries"} Selected
                </span>
              </div>
              <span className="text-muted small d-none d-md-inline">|</span>
              <span className="text-white-50 small d-none d-md-inline">
                Apply batch actions across selected records
              </span>
            </div>

            <div className="d-flex align-items-center gap-2 flex-wrap">
              {recordView === "trash" ? (
                <button
                  disabled={isPending("bulkRestore")}
                  className="btn btn-sm btn-success text-white fw-semibold"
                  onClick={(e) => run("bulkRestore", () => handleBulkRestore(e))}
                >
                  {isPending("bulkRestore") ? <CustomLoader variant="inline" className="me-1" /> : <i className="bi bi-arrow-counterclockwise me-1"></i>}
                  <span>Restore ({selectedLeadIds.length}) Selected Inquiries</span>
                </button>
              ) : (
                <>
                  {/* Assign to Executive */}
                  {can("lead.bulk_assign") && <button
                    className="btn btn-sm btn-outline-custom text-white"
                    onClick={() => {
                      setBulkAssignUser(executiveOptions[0] || "");
                      setShowBulkAssignModal(true);
                    }}
                  >
                    <i className="bi bi-person-check-fill text-info me-1"></i>
                    <span>Assign Executive</span>
                  </button>}

                  {/* Bulk Status Update Dropdown */}
                  {can("lead.bulk_status") && <div className="dropdown position-relative">
                    <button
                      className="btn btn-sm btn-outline-custom dropdown-toggle text-white"
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenStatusDropdown(!openStatusDropdown);
                        setOpenPriorityDropdown(false);
                      }}
                    >
                      <i className="bi bi-tags-fill text-warning me-1"></i>
                      <span>Update Status</span>
                    </button>
                    {openStatusDropdown && (
                      <div
                        className="bulk-dropdown-menu dropdown-menu show leads-box"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <h6 className="dropdown-header text-muted px-2 py-1 small fw-bold">Change Status To:</h6>
                        {STATIC_LEAD_STATUSES.map((stName) => {
                          const matchedStatus = statuses.find(
                            (s) =>
                              s.name?.toLowerCase().trim() === stName.toLowerCase().trim() ||
                              (stName === "Follow-up" && (s.name?.toLowerCase().includes("follow") || s.name === "In Follow-Up")) ||
                              (stName === "Booking Done" && (s.name?.toLowerCase().includes("deal") || s.name?.toLowerCase().includes("booking") || s.name?.toLowerCase().includes("won"))) ||
                              (stName === "Drop" && s.name?.toLowerCase().includes("drop")) ||
                              (stName === "Lost" && s.name?.toLowerCase().includes("lost"))
                          );
                          const iconClass =
                            stName === "New"
                              ? "bi-stars text-primary"
                              : stName === "Follow-up"
                                ? "bi-telephone-forward text-warning"
                                : stName === "Quotation Sent"
                                  ? "bi-file-earmark-spreadsheet text-info"
                                  : stName === "Booking Done"
                                    ? "bi-trophy-fill text-success"
                                    : stName === "Drop"
                                      ? "bi-slash-circle-fill text-warning"
                                      : "bi-x-circle-fill text-danger";

                          return (
                            <button
                              key={stName}
                              type="button"
                              className="dropdown-item d-flex align-items-center gap-2 py-2"
                              onClick={() => handleBulkStatusUpdate(matchedStatus?.id || null, stName)}
                            >
                              <i className={`bi ${iconClass}`}></i>
                              <span className="fw-semibold">{stName}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>}

                  {/* Bulk Priority Update Dropdown */}
                  {can("lead.bulk_priority") && <div className="dropdown position-relative">
                    <button
                      className="btn btn-sm btn-outline-custom dropdown-toggle text-white"
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenPriorityDropdown(!openPriorityDropdown);
                        setOpenStatusDropdown(false);
                      }}
                    >
                      <i className="bi bi-fire text-danger me-1"></i>
                      <span>Set Priority</span>
                    </button>
                    {openPriorityDropdown && (
                      <div
                        className="bulk-dropdown-menu dropdown-menu show leads-box"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <h6 className="dropdown-header text-muted px-2 py-1 small fw-bold">Set Temperature:</h6>
                        <button
                          type="button"
                          className="dropdown-item text-danger fw-semibold"
                          onClick={() => handleBulkPriorityUpdate("Hot")}
                        >
                          🔥 Hot Priority
                        </button>
                        <button
                          type="button"
                          className="dropdown-item text-warning fw-semibold"
                          onClick={() => handleBulkPriorityUpdate("Warm")}
                        >
                          ☀️ Warm Priority
                        </button>
                        <button
                          type="button"
                          className="dropdown-item text-info fw-semibold"
                          onClick={() => handleBulkPriorityUpdate("Cold")}
                        >
                          ❄️ Cold Priority
                        </button>
                      </div>
                    )}
                  </div>}

                  {/* Export Selected to CSV */}
                  {isSuperAdmin && <button
                    className="btn btn-sm btn-outline-custom text-white"
                    onClick={() => handleExportCSV(true)}
                    title="Download CSV for selected leads only"
                  >
                    <i className="bi bi-file-earmark-arrow-down text-success me-1"></i>
                    <span>Export ({selectedLeadIds.length})</span>
                  </button>}

                  {/* Bulk Delete */}
                  {isSuperAdmin && <button
                    className="btn btn-sm btn-outline-danger"
                    onClick={() => setShowBulkDeleteModal(true)}
                  >
                    <i className="bi bi-trash me-1"></i>
                    <span>Delete</span>
                  </button>}
                </>
              )}

              {/* Clear selection */}
              <button
                className="btn btn-sm btn-link text-white-50 text-decoration-none p-1"
                onClick={handleClearSelection}
                title="Clear all selected"
              >
                <i className="bi bi-x-lg me-1"></i>Clear
              </button>
            </div>
          </div>
        )}

        {/* Leads Table Card */}
        <div className="card">
          <div className="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <h5 className="card-title mb-0">Customer Prospects</h5>
              <span className="badge bg-primary-subtle text-white rounded-pill px-2">
                {filteredLeads.length} Inquiries
              </span>
              {(startDate || endDate) && (
                <span className="badge bg-info-subtle text-info border border-info rounded-pill px-2 small">
                  <i className="bi bi-calendar3 me-1"></i>
                  Date Filter Active
                </span>
              )}
              {selectedLeadIds.length > 0 && (
                <span className="badge bg-warning-subtle text-warning border border-warning rounded-pill px-2">
                  {selectedLeadIds.length} Selected
                </span>
              )}
            </div>

            <div className="d-flex flex-wrap align-items-center gap-2">
              <select
                className="form-select form-select-sm ui-head-cell-w-125"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="">All Priorities</option>
                <option value="Hot">🔥 Hot</option>
                <option value="Warm">☀️ Warm</option>
                <option value="Cold">❄️ Cold</option>
              </select>

              <select
                className="form-select form-select-sm ui-head-cell-w-125"
                value={segmentFilter}
                onChange={(e) => setSegmentFilter(e.target.value)}
              >
                <option value="">All Segments</option>
                <option value="4 Wheeler">4 Wheeler</option>
                <option value="2 Wheeler">2 Wheeler</option>
              </select>

              <select
                className="form-select form-select-sm leads-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                {STATIC_LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              {/* Search Bar */}
              <div className="position-relative leads-box-2">
                <input
                  type="text"
                  className="form-control form-control-sm pe-4"
                  placeholder="Search name, phone..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  title="Search leads by name, phone, email, model, home town, posting"
                />
                {searchTerm && (
                  <button
                    type="button"
                    className="btn btn-link p-0 position-absolute end-0 top-50 translate-middle-y me-2 text-muted text-decoration-none ui-btn-fs-12-bg-bordered"
                    onClick={() => setSearchTerm("")}
                    title="Clear search"
                  >
                    <i className="bi bi-x-circle-fill"></i>
                  </button>
                )}
              </div>

              {/* Created Date Filter: From */}
              <div className="input-group input-group-sm ui-box-minw-185">
                <span className="input-group-text bg-light text-muted px-2" title="Filter by Created Date From">
                  <i className="bi bi-calendar-event me-1 text-primary"></i>
                  <span className="ui-text-fs-11-fw-600">From</span>
                </span>
                <DateInput

                  className="form-control form-control-sm"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  title="Filter by created date from"
                />
              </div>

              {/* Created Date Filter: To */}
              <div className="input-group input-group-sm ui-box-minw-175">
                <span className="input-group-text bg-light text-muted px-2" title="Filter by Created Date To">
                  <i className="bi bi-calendar-check me-1 text-primary"></i>
                  <span className="ui-text-fs-11-fw-600">To</span>
                </span>
                <DateInput

                  className="form-control form-control-sm"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  title="Filter by created date to"
                />
              </div>

              {/* Clear Date Filter Button */}
              {(startDate || endDate) && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-danger px-2 d-flex align-items-center gap-1 ui-btn-h-31-fs-13"
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                  }}
                  title="Clear Created Date Filter"
                >
                  <i className="bi bi-x-circle"></i>
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          <div className="table-responsive ui-box">
            <table className="table table-custom align-middle">
              <thead>
                <tr>
                  <th className="text-center ui-head-cell-w-42">
                    <input
                      type="checkbox"
                      className="form-check-input"
                      checked={isAllSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = isSomeSelected;
                      }}
                      onChange={handleSelectAll}
                      title={isAllSelected ? "Deselect all visible leads" : "Select all visible leads"}
                      aria-label="Select all leads"
                    />
                  </th>
                  <th className="ui-head-cell-w-45">No</th>
                  <th className="text-center ui-head-cell-w-70">Actions</th>
                  <th>Customer</th>
                  <th>Vehicle Requirement</th>
                  <th>Priority & Status</th>
                  <th>Assign To</th>
                  <th>Assign By</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan="8" className="text-center py-4 text-muted">
                      <CustomLoader variant="inline" className="me-2" />
                      Loading leads from API...
                    </td>
                  </tr>
                ) : filteredLeads.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="text-center py-4 text-muted">
                      No inquiries found. Click <strong>Add Customer Inquiry</strong> to register a new prospect.
                    </td>
                  </tr>
                ) : (
                  paginatedLeads.map((lead, index) => {
                    const isSelected = selectedLeadIds.includes(lead.id);
                    return (
                      <tr key={lead.id} className={isSelected ? "selected-row" : ""}>
                        <td className="text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            className="form-check-input"
                            checked={isSelected}
                            onChange={() => handleSelectRow(lead.id)}
                            aria-label={`Select lead ${lead.name}`}
                          />
                        </td>
                        <td>
                          <span className="text-muted small">{(currentPage - 1) * perPage + index + 1}</span>
                        </td>

                        {/* 1. Actions First Column */}
                        <td className="text-center" onClick={(e) => e.stopPropagation()}>
                          {recordView === "trash" ? (
                            <div className="d-flex align-items-center justify-content-center gap-1.5">
                              <button
                                disabled={isPending(`restoreLead-${lead.id}`)}
                                type="button"
                                className="btn btn-sm btn-outline-success fw-semibold d-inline-flex align-items-center gap-1 shadow-xs leads-btn"
                                title="Restore Inquiry, Follow-Ups & Quotations"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  run(`restoreLead-${lead.id}`, () => handleRestoreLead(lead.id));
                                }}
                              >
                                {isPending(`restoreLead-${lead.id}`) ? <CustomLoader variant="inline" /> : <i className="bi bi-arrow-counterclockwise"></i>}
                                <span>Restore</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger fw-semibold d-inline-flex align-items-center gap-1 shadow-xs leads-btn"
                                title="Permanently Delete Forever"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPermanentDeleteTarget(lead);
                                }}
                              >
                                <i className="bi bi-trash3"></i>
                                <span>Delete</span>
                              </button>
                            </div>
                          ) : (
                            <div className="dropdown position-relative d-inline-block">
                              <button
                                type="button"
                                className="btn btn-sm btn-light border rounded-circle shadow-none p-0 d-inline-flex align-items-center justify-content-center ui-btn-size-32-clickable"
                                title="Inquiry Actions"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveActionMenuId(activeActionMenuId === lead.id ? null : lead.id);
                                }}
                              >
                                <i className="bi bi-three-dots-vertical fs-6 text-dark"></i>
                              </button>

                              {activeActionMenuId === lead.id && (
                                <div
                                  className="dropdown-menu show shadow-lg border rounded-3 p-1.5 position-absolute start-0 text-start leads-box-3"
                                  style={{ top: index >= Math.max(1, paginatedLeads.length - 4) ? "auto" : "100%", bottom: index >= Math.max(1, paginatedLeads.length - 4) ? "calc(100% + 4px)" : "auto" }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {/* 1. Log Follow-Up Call (First) - Hide if Booking Done */}
                                  {(can("lead.followup") || can("followup.log_call") || !currentUser) &&
                                    !isLeadBookingDone(lead, convertedLeadIds) && (
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2.5 py-2 px-3 rounded-2 text-dark ui-btn-fs-14"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleOpenFollowUpModal(lead);
                                      }}
                                    >
                                      <i className="bi bi-telephone-plus text-primary text-center leads-icon"></i>
                                      <span>Log Follow-Up</span>
                                    </button>
                                  )}

                                  {/* 2. Send Quotation (Second) */}
                                  {can("lead.send_quotation") && (
                                    <Link
                                      href={`/admin/quotation/create?lead_id=${lead.id}`}
                                      className="dropdown-item d-flex align-items-center gap-2.5 py-2 px-3 rounded-2 text-dark text-decoration-none ui-btn-fs-14"
                                      onClick={() => setActiveActionMenuId(null)}
                                    >
                                      <i className="bi bi-file-earmark-spreadsheet text-info text-center leads-icon"></i>
                                      <span>Send Quotation</span>
                                    </Link>
                                  )}

                                  {/* 3. Convert to Deal (Third) - Hide for Accountant or if already Deal & Booking */}
                                  {!isAccountantUser &&
                                    !((lead.status_name || lead.status?.name || lead.status || "").toLowerCase().includes("deal") ||
                                    (lead.status_name || lead.status?.name || lead.status || "").toLowerCase().includes("booking") ||
                                    convertedLeadIds.includes(lead.id)) && (
                                      <button
                                        type="button"
                                        className="dropdown-item d-flex align-items-center gap-2.5 py-2 px-3 rounded-2 fw-semibold text-success ui-btn-fs-14"
                                        onClick={() => {
                                          setActiveActionMenuId(null);
                                          setConvertDealTarget(lead);
                                        }}
                                      >
                                        <i className="bi bi-trophy-fill text-success text-center leads-icon"></i>
                                        <span>Convert Booking</span>
                                      </button>
                                    )}

                                  <div className="dropdown-divider my-1"></div>

                                  {/* 4. View Inquiry Details */}
                                  {(can("lead.view_assigned") || can("lead.view_all")) && (
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2.5 py-2 px-3 rounded-2 text-dark ui-btn-fs-14"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleOpenViewLead(lead);
                                      }}
                                    >
                                      <i className="bi bi-eye text-secondary text-center leads-icon"></i>
                                      <span>View Inquiry Details</span>
                                    </button>
                                  )}

                                  {/* Edit Lead */}
                                  {can("lead.edit") && (
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2.5 py-2 px-3 rounded-2 text-dark ui-btn-fs-14"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        const matchedUser =
                                          (lead.assigned_to &&
                                            usersList.find((u) => String(u.id) === String(lead.assigned_to))) ||
                                          usersList.find(
                                            (u) =>
                                              `${u.name} (${u.role || "Executive"})` ===
                                              (lead.assigned_to_display || lead.assigned_user_name) ||
                                              u.name === (lead.assigned_user?.name || lead.assigned_user_name)
                                          );
                                        const resolvedAssignedOption = matchedUser
                                          ? `${matchedUser.name} (${matchedUser.role || "Executive"})`
                                          : (lead.assigned_to_display || lead.assigned_user_name || executiveOptions[0] || "");
                                        setEditLead({
                                          id: lead.id,
                                          name: lead.name,
                                          email: lead.email || "",
                                          phone: lead.phone ? String(lead.phone).replace(/\D/g, "").slice(-10) : "",
                                          city: lead.city || lead.home_town || "",
                                          posting: lead.posting || "",
                                          state: lead.state || "",
                                          birth_date: lead.birth_date ? lead.birth_date.split("T")[0] : "",
                                          anniversary_date: lead.anniversary_date ? lead.anniversary_date.split("T")[0] : "",
                                          vehicle_segment: lead.vehicle_segment || "4 Wheeler",
                                          brand_id: lead.brand_id || "",
                                          model_id: lead.model_id || "",
                                          variant_id: lead.variant_id || "",
                                          model_variant: lead.model_variant || "",
                                          priority: lead.priority || "Hot",
                                          purchase_timeline: lead.purchase_timeline || "Immediate (Within 7 Days)",
                                          variant_price: lead.variant?.price || lead.variant?.on_road_price || "",
                                          budget: lead.budget || "",
                                          source_id: lead.source_id || "",
                                          status_id: lead.status_id || "",
                                          status_name: lead.status_name || lead.status?.name || "New",
                                          assigned_to: lead.assigned_to || matchedUser?.id || "",
                                          assigned_user_name: resolvedAssignedOption,
                                        });
                                        if (lead.brand_id) fetchEditModels(lead.brand_id);
                                        if (lead.model_id) fetchEditVariants(lead.model_id);
                                      }}
                                    >
                                      <i className="bi bi-pencil-square text-warning text-center leads-icon"></i>
                                      <span>Edit Inquiry</span>
                                    </button>
                                  )}

                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        {/* 2. Customer Column with Clickable Name and Lead Created Date */}
                        <td>
                          <div>
                            <div className="d-flex align-items-center gap-2 flex-wrap">
                              <Link
                                href={getLeadProfileHref(lead.id)}
                                className="customer-name-link fw-semibold text-decoration-none d-inline-flex align-items-center gap-1 hover-underline"
                                title="Click to view complete 360 lead profile"
                              >
                                <span>{lead.name}</span>
                                <i className="bi bi-box-arrow-up-right ui-text-fs-11-3"></i>
                              </Link>
                              {lead.is_birthday_today && (
                                <span className="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-0 ui-text-fs-10">
                                  🎂 Birthday Today
                                </span>
                              )}
                              {lead.is_anniversary_today && (
                                <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-0 ui-text-fs-10">
                                  💐 Anniversary Today
                                </span>
                              )}
                            </div>
                            <div className="d-flex align-items-center gap-2 mt-1">
                              <span className="text-muted small">
                                <i className="bi bi-telephone me-1"></i>
                                {lead.phone}
                              </span>
                              {(lead.city || lead.home_town) && (
                                <span className="text-muted small" title="Home Town">
                                  <i className="bi bi-house-door me-1 text-primary"></i>
                                  {lead.city || lead.home_town}
                                </span>
                              )}
                              {lead.posting && (
                                <span className="badge bg-light text-dark border px-1.5 py-0.5 ui-text-fs-11" title="Posting Location">
                                  <i className="bi bi-geo-alt-fill text-danger me-1"></i>
                                  {lead.posting}
                                </span>
                              )}
                            </div>
                            {lead.created_at && (
                              <div className="text-muted small mt-1 ui-text-fs-11">
                                <i className="bi bi-calendar3 me-1 text-secondary"></i>
                                Created: {formatDateDDMMYYYY(lead.created_at)}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 3. Vehicle Requirement Column (with Source Badge inside & Discount Pending below) */}
                        <td>
                          <div>
                            <div className="text-dark fw-semibold">
                              {lead.model_variant || (lead.variant ? `${lead.model?.name ? lead.model.name + " " : ""}${lead.variant.name}` : lead.model?.name || "General Inquiry")}
                            </div>
                            <div className="d-flex align-items-center gap-1 mt-1 flex-wrap">
                              <span className="badge bg-secondary-subtle text-black small ui-text-fs-11">
                                {lead.brand?.name || lead.brand_name || lead.vehicle_segment}
                              </span>
                              {/* Source Badge inside Vehicle Requirement */}
                              <span className="badge bg-dark border text-light ui-text-fs-10" title="Inquiry Source">
                                <i className="bi bi-broadcast me-1 text-warning"></i>
                                {lead.source?.title || lead.source_name || "Direct"}
                              </span>
                            </div>
                            {/* Discount Pending badge moved here under Vehicle Requirement per Task 2 */}
                            {(lead.discount_approval_status === "pending" ||
                              lead.has_discount_pending ||
                              lead.status_name === "Discount Pending" ||
                              lead.status?.name === "Discount Pending") && (
                                <div className="mt-1">
                                  <span
                                    className="badge bg-warning-subtle text-dark border border-warning-subtle fw-semibold d-inline-flex align-items-center gap-1 ui-text-fs-10-2"
                                    title="Discount Approval Requested"
                                  >
                                    <i className="bi bi-tag-fill text-warning"></i>
                                    <span>Discount Pending</span>
                                    {lead.requested_discount ? ` (₹${Number(lead.requested_discount).toLocaleString("en-IN")})` : ""}
                                  </span>
                                </div>
                              )}
                          </div>
                        </td>

                        {/* 4. Priority & Status Combined Column (Static clean statuses) */}
                        <td>
                          <div className="d-flex flex-column gap-1 align-items-start">
                            <span
                              className={`badge ${lead.priority === "Hot"
                                ? "bg-danger-subtle text-danger border border-danger-subtle"
                                : lead.priority === "Warm"
                                  ? "bg-warning-subtle text-warning border border-warning-subtle"
                                  : "bg-info-subtle text-info border border-info-subtle"
                                } ui-text-fs-11-5`}
                            >
                              {lead.priority === "Hot" ? "🔥 Hot" : lead.priority === "Warm" ? "☀️ Warm" : "❄️ Cold"}
                            </span>
                            {renderLeadStatusBadge(
                              lead.status_name === "Discount Pending" || lead.status?.name === "Discount Pending"
                                ? "Follow-up"
                                : (lead.status_name || lead.status?.name || "New")
                            )}
                          </div>
                        </td>

                        {/* 5. Assign To */}
                        <td>
                          <span className="text-dark small fw-medium">
                            {lead.assigned_to_display || lead.assigned_user?.name || lead.assigned_user_name || "-"}
                          </span>
                        </td>

                        {/* 6. Assign By */}
                        <td>
                          <span
                            className={`badge ${lead.assigned_by_display && lead.assigned_by_display !== "-"
                              ? "bg-secondary-subtle text-black border border-secondary fw-semibold"
                              : "text-muted"
                              } small px-2 py-1 ui-text-fs-11`}
                          >
                            {lead.assigned_by_display && lead.assigned_by_display !== "-" ? (
                              <>
                                <i className="bi bi-person-check-fill text-dark me-1"></i>
                                {lead.assigned_by_display}
                              </>
                            ) : (
                              "-"
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {!isLoading && filteredLeads.length > 0 && (
            <Pagination
              currentPage={currentPage}
              lastPage={lastPage}
              total={totalItems}
              perPage={perPage}
              onPageChange={(page) => setCurrentPage(page)}
              onPerPageChange={(newPerPage) => {
                setPerPage(newPerPage);
                setCurrentPage(1);
              }}
              perPageOptions={[10, 20, 50, 100]}
              itemName="leads"
            />
          )}
        </div>

        {/* ------------------------------------------------------------------
            ADD LEAD MODAL (Matches user's exact UI screenshot)
            ------------------------------------------------------------------ */}
        {showAddModal && (
          <div className="modal-backdrop-custom">
            <div
              className="modal-dialog-custom d-flex flex-column leads-box-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header-custom d-flex justify-content-between align-items-center flex-shrink-0">
                <h5 className="modal-title-custom d-flex align-items-center gap-2 text-white mb-0 fs-5 fw-bold">
                  <i className="bi bi-person-plus-fill text-info"></i> Add New Customer Inquiry
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowAddModal(false)}
                ></button>
              </div>

              <form onSubmit={handleAddSubmit} className="d-flex flex-column flex-grow-1 overflow-hidden leads-form">
                <div className="modal-body-custom py-3 flex-grow-1 ui-box-10">
                  {/* SECTION 1: Customer Details */}
                  <h6 className="text-dark fw-bold mb-3 pb-1 border-bottom border-secondary">
                    1. Customer Details
                  </h6>

                  <div className="row g-3 mb-3">
                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        Customer Full Name <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Captain Vikram Rathore"
                        required
                        value={formData.name || ""}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        autoFocus
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">Email Address</label>
                      <input
                        type="email"
                        className="form-control"
                        placeholder="vikram.rathore@defmail.com"
                        value={formData.email || ""}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        Phone Number <span className="text-danger">*</span>
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        pattern="[6-9][0-9]{9}"
                        maxLength={10}
                        className="form-control"
                        placeholder="e.g. 9876543210"
                        required
                        value={formData.phone || ""}
                        onChange={(e) => {
                          const onlyNums = e.target.value.replace(/\D/g, "").slice(0, 10);
                          setFormData({ ...formData, phone: onlyNums });
                        }}
                      />
                      {formData.phone && !/^[6-9]/.test(formData.phone) && (
                        <small className="text-danger d-block mt-1">
                          Mobile number must start with 6, 7, 8, or 9.
                        </small>
                      )}
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        <i className="bi bi-house-door me-1 text-primary"></i> Home Town
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Pune, Delhi, Jaipur"
                        value={formData.city || ""}
                        onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        <i className="bi bi-geo-alt me-1 text-danger"></i> Posting
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Leh, Srinagar, Pune Cantonment"
                        value={formData.posting || ""}
                        onChange={(e) => setFormData({ ...formData, posting: e.target.value })}
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">State</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Maharashtra, Rajasthan"
                        value={formData.state || ""}
                        onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        <i className="bi bi-cake2-fill text-danger me-1"></i> Birth Date (Birthday)
                      </label>
                      <DateInput

                        className="form-control"
                        max={new Date().toISOString().split("T")[0]}
                        value={formData.birth_date || ""}
                        onChange={(e) => setFormData({ ...formData, birth_date: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        <i className="bi bi-heart-fill text-primary me-1"></i> Anniversary Date
                      </label>
                      <DateInput

                        className="form-control"
                        max={new Date().toISOString().split("T")[0]}
                        value={formData.anniversary_date || ""}
                        onChange={(e) => setFormData({ ...formData, anniversary_date: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* SECTION 2: Vehicle Requirement & Inquiry Priority */}
                  <h6 className="text-dark fw-bold mb-3 pb-1 border-bottom border-secondary mt-4">
                    2. Vehicle Requirement & Inquiry Priority
                  </h6>

                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small mb-1">
                      Vehicle Segment <span className="text-danger">*</span>
                    </label>
                    <div
                      className="p-2 rounded-2 d-flex align-items-center gap-4 dark-selection-box ui-box-bg-bordered dark-surface"
                    >
                      <div className="form-check mb-0">
                        <input
                          className="form-check-input"
                          type="radio"
                          name="addSeg"
                          id="addSeg2W"
                          value="2 Wheeler"
                          checked={formData.vehicle_segment === "2 Wheeler"}
                          onChange={(e) => {
                            const newSeg = e.target.value;
                            const isCurrentBrandValid = brands.some(
                              (b) => String(b.id) === String(formData.brand_id) && isBrandMatchingSegment(b, newSeg)
                            );
                            setFormData({
                              ...formData,
                              vehicle_segment: newSeg,
                              ...(isCurrentBrandValid ? {} : { brand_id: "", model_id: "", variant_id: "", model_variant: "" }),
                            });
                            if (!isCurrentBrandValid) {
                              setAddModels([]);
                              setAddVariants([]);
                            }
                          }}
                        />
                        <label className="form-check-label small ui-label-color" htmlFor="addSeg2W">
                          <i className="bi bi-bicycle text-info me-1"></i> 2 Wheeler (Bike / Scooter)
                        </label>
                      </div>

                      <div className="form-check mb-0">
                        <input
                          className="form-check-input"
                          type="radio"
                          name="addSeg"
                          id="addSeg4W"
                          value="4 Wheeler"
                          checked={formData.vehicle_segment === "4 Wheeler"}
                          onChange={(e) => {
                            const newSeg = e.target.value;
                            const isCurrentBrandValid = brands.some(
                              (b) => String(b.id) === String(formData.brand_id) && isBrandMatchingSegment(b, newSeg)
                            );
                            setFormData({
                              ...formData,
                              vehicle_segment: newSeg,
                              ...(isCurrentBrandValid ? {} : { brand_id: "", model_id: "", variant_id: "", model_variant: "" }),
                            });
                            if (!isCurrentBrandValid) {
                              setAddModels([]);
                              setAddVariants([]);
                            }
                          }}
                        />
                        <label className="form-check-label small ui-label-color" htmlFor="addSeg4W">
                          <i className="bi bi-car-front-fill text-primary me-1"></i> 4 Wheeler (Car / SUV)
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="row g-3 mb-3">
                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        Brand Name <span className="text-danger">*</span>
                      </label>
                      <select
                        className="form-select"
                        value={formData.brand_id}
                        disabled={!formData.vehicle_segment}
                        onChange={(e) => {
                          const bId = e.target.value;
                          setFormData({ ...formData, brand_id: bId, model_id: "", variant_id: "", model_variant: "", variant_price: "" });
                          fetchAddModels(bId);
                        }}
                      >
                        <option value="">
                          {formData.vehicle_segment ? "Select Brand" : "Select Segment First"}
                        </option>
                        {brands
                          .filter((b) => isBrandMatchingSegment(b, formData.vehicle_segment))
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        Model {isLoadingAddModels && <CustomLoader variant="inline" className="ms-1" />}
                      </label>
                      <select
                        className="form-select"
                        value={formData.model_id}
                        disabled={!formData.brand_id || isLoadingAddModels}
                        onChange={(e) => {
                          const mId = e.target.value;
                          const selectedM = addModels.find((m) => String(m.id) === String(mId));
                          const modelName = selectedM ? selectedM.name : "";
                          setFormData({ ...formData, model_id: mId, variant_id: "", model_variant: modelName, variant_price: "" });
                          fetchAddVariants(mId);
                        }}
                      >
                        <option value="">{formData.brand_id ? "Select Model" : "Select Brand First"}</option>
                        {addModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        Variant {isLoadingAddVariants && <CustomLoader variant="inline" className="ms-1" />}
                      </label>
                      <select
                        className="form-select"
                        value={formData.variant_id}
                        disabled={!formData.model_id || isLoadingAddVariants}
                        onChange={(e) => {
                          const vId = e.target.value;
                          const selectedV = addVariants.find((v) => String(v.id) === String(vId));
                          const selectedM = addModels.find((m) => String(m.id) === String(formData.model_id));
                          const modelName = selectedM ? selectedM.name : "";
                          const variantName = selectedV ? selectedV.name : "";
                          const vPrice = selectedV && selectedV.price ? selectedV.price : (selectedV?.on_road_price || "");
                          setFormData({
                            ...formData,
                            variant_id: vId,
                            model_variant: variantName ? `${modelName} ${variantName}`.trim() : modelName,
                            variant_price: vId ? (vPrice ? String(vPrice) : "") : "",
                          });
                        }}
                      >
                        <option value="">{formData.model_id ? "Select Variant" : "Select Model First"}</option>
                        {addVariants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Custom model/variant input if needed */}
                    <div className="col-12 mt-1">
                      <label className="form-label text-muted small">
                        Vehicle Variant / Model Name (Auto-filled or Custom) <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="e.g. Brezza ZDI, Safari Dark Edition"
                        required
                        value={formData.model_variant || ""}
                        onChange={(e) => setFormData({ ...formData, model_variant: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small mb-1">
                        Inquiry Priority / Temperature <span className="text-danger">*</span>
                      </label>
                      <div
                        className="p-2 rounded-2 d-flex align-items-center gap-3 dark-selection-box ui-box-bg-bordered dark-surface"
                      >
                        <div className="form-check mb-0">
                          <input
                            className="form-check-input"
                            type="radio"
                            name="addPriority"
                            id="addPrioHot"
                            value="Hot"
                            checked={formData.priority === "Hot"}
                            onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                          />
                          <label className="form-check-label small fw-bold leads-label" htmlFor="addPrioHot">
                            🔥 Hot
                          </label>
                        </div>

                        <div className="form-check mb-0">
                          <input
                            className="form-check-input"
                            type="radio"
                            name="addPriority"
                            id="addPrioWarm"
                            value="Warm"
                            checked={formData.priority === "Warm"}
                            onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                          />
                          <label className="form-check-label small fw-bold leads-label-2" htmlFor="addPrioWarm">
                            ☀️ Warm
                          </label>
                        </div>

                        <div className="form-check mb-0">
                          <input
                            className="form-check-input"
                            type="radio"
                            name="addPriority"
                            id="addPrioCold"
                            value="Cold"
                            checked={formData.priority === "Cold"}
                            onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                          />
                          <label className="form-check-label small fw-bold leads-label-3" htmlFor="addPrioCold">
                            ❄️ Cold
                          </label>
                        </div>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        Planning In (Purchase Timeline)
                      </label>
                      <select
                        className="form-select"
                        value={formData.purchase_timeline}
                        onChange={(e) => setFormData({ ...formData, purchase_timeline: e.target.value })}
                      >
                        <option value="Immediate (Within 7 Days)">Immediate (Within 7 Days)</option>
                        <option value="15-30 Days">15-30 Days</option>
                        <option value="1-3 Months">1-3 Months</option>
                        <option value="Exploring / Later">Exploring / Later</option>
                      </select>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        Variant Price (₹) <span className="text-muted fw-normal">(Auto from Variant)</span>
                      </label>
                      <div className="input-group ui-box-11" title="Auto-filled from selected variant price">
                        <span className="input-group-text bg-light fw-bold">₹</span>
                        <input
                          type="number"
                          className="form-control fw-bold leads-input"
                          placeholder="Select Variant to auto-fill"
                          value={formData.variant_price || ""}
                          disabled
                          readOnly
                          tabIndex={-1}
                        />
                        <span className="input-group-text bg-light text-muted" title="Locked">
                          <i className="bi bi-lock-fill"></i>
                        </span>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        Budget (₹) <span className="text-muted fw-normal">(For Quotation Range)</span>
                      </label>
                      <div className="input-group">
                        <span className="input-group-text bg-light fw-bold">₹</span>
                        <input
                          type="number"
                          className="form-control fw-bold"
                          placeholder="e.g. 1200000"
                          min="0"
                          value={formData.budget || ""}
                          onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* SECTION 3: Lead Tracking & Assignment */}
                  <h6 className="text-dark fw-bold mb-3 pb-1 border-bottom border-secondary mt-4">
                    3. Inquiry Tracking & Assignment
                  </h6>

                  <div className="row g-3">
                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">Inquiry Source</label>
                      <select
                        className="form-select"
                        value={formData.source_id}
                        onChange={(e) => setFormData({ ...formData, source_id: e.target.value })}
                      >
                        <option value="">Choose Source</option>
                        {sources.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">Inquiry Status</label>
                      <select
                        className="form-select"
                        value={formData.status_name || "New"}
                        onChange={(e) => setFormData({ ...formData, status_name: e.target.value })}
                      >
                        {STATIC_LEAD_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        Assigned Executive <span className="text-danger">*</span>
                      </label>
                      {isSalesExecutive ? (
                        <>
                          <input
                            type="text"
                            className="form-control bg-light text-dark fw-semibold"
                            value={selfAssignLabel || currentUser?.name || "Self"}
                            disabled
                            readOnly
                          />
                          <small className="text-muted">Auto-assigned to your profile</small>
                        </>
                      ) : (
                        <select
                          className="form-select"
                          value={formData.assigned_user_name}
                          onChange={(e) => setFormData({ ...formData, assigned_user_name: e.target.value })}
                          required
                        >
                          <option value="">Choose Executive</option>
                          {executiveOptions.map((opt, idx) => (
                            <option key={`${opt}-${idx}`} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>

                <div className="modal-footer-custom d-flex justify-content-end gap-2 flex-shrink-0 border-top border-secondary border-opacity-10 leads-box-5">
                  <button
                    type="button"
                    className="btn btn-outline-custom"
                    onClick={() => setShowAddModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary d-inline-flex align-items-center gap-1"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? <CustomLoader variant="inline" /> : <i className="bi bi-check2"></i>}
                    <span>{isSubmitting ? "Saving..." : "Save Inquiry"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------------
            EDIT LEAD MODAL
            ------------------------------------------------------------------ */}
        {editLead && (
          <div className="modal-backdrop-custom">
            <div
              className="modal-dialog-custom d-flex flex-column leads-box-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header-custom d-flex justify-content-between align-items-center flex-shrink-0">
                <h5 className="modal-title-custom d-flex align-items-center gap-2 text-white mb-0 fs-5 fw-bold">
                  <i className="bi bi-pencil-square text-info"></i> Edit Customer Inquiry
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setEditLead(null)}
                ></button>
              </div>

              <form onSubmit={handleEditSubmit} className="d-flex flex-column flex-grow-1 overflow-hidden leads-form">
                <div className="modal-body-custom py-3 flex-grow-1 ui-box-10">
                  {/* Customer Details */}
                  <h6 className="text-dark fw-bold mb-3 pb-1 border-bottom border-secondary">
                    1. Customer Details
                  </h6>

                  <div className="row g-3 mb-3">
                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        Customer Full Name <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        required
                        value={editLead.name}
                        onChange={(e) => setEditLead({ ...editLead, name: e.target.value })}
                        autoFocus
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">Email Address</label>
                      <input
                        type="email"
                        className="form-control"
                        value={editLead.email}
                        onChange={(e) => setEditLead({ ...editLead, email: e.target.value })}
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        Phone Number <span className="text-danger">*</span>
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        pattern="[6-9][0-9]{9}"
                        maxLength={10}
                        className="form-control"
                        placeholder="e.g. 9876543210"
                        required
                        value={editLead.phone}
                        onChange={(e) => {
                          const onlyNums = e.target.value.replace(/\D/g, "").slice(0, 10);
                          setEditLead({ ...editLead, phone: onlyNums });
                        }}
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        <i className="bi bi-house-door me-1 text-primary"></i> Home Town
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Pune, Delhi, Jaipur"
                        value={editLead.city || ""}
                        onChange={(e) => setEditLead({ ...editLead, city: e.target.value })}
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        <i className="bi bi-geo-alt me-1 text-danger"></i> Posting
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Leh, Srinagar, Pune Cantonment"
                        value={editLead.posting || ""}
                        onChange={(e) => setEditLead({ ...editLead, posting: e.target.value })}
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">State</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Maharashtra, Rajasthan"
                        value={editLead.state || ""}
                        onChange={(e) => setEditLead({ ...editLead, state: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        <i className="bi bi-cake2-fill text-danger me-1"></i> Birth Date
                      </label>
                      <DateInput

                        className="form-control"
                        max={new Date().toISOString().split("T")[0]}
                        value={editLead.birth_date ? (editLead.birth_date.split('T')[0] || editLead.birth_date) : ""}
                        onChange={(e) => setEditLead({ ...editLead, birth_date: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        <i className="bi bi-heart-fill text-primary me-1"></i> Anniversary Date
                      </label>
                      <DateInput

                        className="form-control"
                        max={new Date().toISOString().split("T")[0]}
                        value={editLead.anniversary_date ? (editLead.anniversary_date.split('T')[0] || editLead.anniversary_date) : ""}
                        onChange={(e) => setEditLead({ ...editLead, anniversary_date: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Vehicle Requirement */}
                  <h6 className="text-dark fw-bold mb-3 pb-1 border-bottom border-secondary mt-4">
                    2. Vehicle Requirement & Priority
                  </h6>

                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small mb-1">
                      Vehicle Segment <span className="text-danger">*</span>
                    </label>
                    <div
                      className="p-2 rounded-2 d-flex align-items-center gap-4 dark-selection-box ui-box-bg-bordered dark-surface"
                    >
                      <div className="form-check mb-0">
                        <input
                          className="form-check-input"
                          type="radio"
                          name="editSeg"
                          id="editSeg2W"
                          value="2 Wheeler"
                          checked={editLead.vehicle_segment === "2 Wheeler"}
                          onChange={(e) => {
                            const newSeg = e.target.value;
                            const isCurrentBrandValid = brands.some(
                              (b) => String(b.id) === String(editLead.brand_id) && isBrandMatchingSegment(b, newSeg)
                            );
                            setEditLead({
                              ...editLead,
                              vehicle_segment: newSeg,
                              ...(isCurrentBrandValid ? {} : { brand_id: "", model_id: "", variant_id: "", model_variant: "" }),
                            });
                            if (!isCurrentBrandValid) {
                              setEditModels([]);
                              setEditVariants([]);
                            }
                          }}
                        />
                        <label className="form-check-label small ui-label-color" htmlFor="editSeg2W">
                          <i className="bi bi-bicycle text-info me-1"></i> 2 Wheeler (Bike / Scooter)
                        </label>
                      </div>

                      <div className="form-check mb-0">
                        <input
                          className="form-check-input"
                          type="radio"
                          name="editSeg"
                          id="editSeg4W"
                          value="4 Wheeler"
                          checked={editLead.vehicle_segment === "4 Wheeler" || !editLead.vehicle_segment}
                          onChange={(e) => {
                            const newSeg = e.target.value;
                            const isCurrentBrandValid = brands.some(
                              (b) => String(b.id) === String(editLead.brand_id) && isBrandMatchingSegment(b, newSeg)
                            );
                            setEditLead({
                              ...editLead,
                              vehicle_segment: newSeg,
                              ...(isCurrentBrandValid ? {} : { brand_id: "", model_id: "", variant_id: "", model_variant: "" }),
                            });
                            if (!isCurrentBrandValid) {
                              setEditModels([]);
                              setEditVariants([]);
                            }
                          }}
                        />
                        <label className="form-check-label small ui-label-color" htmlFor="editSeg4W">
                          <i className="bi bi-car-front-fill text-primary me-1"></i> 4 Wheeler (Car / SUV)
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="row g-3 mb-3">
                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">Brand Name</label>
                      <select
                        className="form-select"
                        value={editLead.brand_id || ""}
                        onChange={(e) => {
                          const bId = e.target.value;
                          setEditLead({ ...editLead, brand_id: bId, model_id: "", variant_id: "", model_variant: "", variant_price: "" });
                          fetchEditModels(bId);
                        }}
                      >
                        <option value="">Select Brand</option>
                        {brands
                          .filter((b) => isBrandMatchingSegment(b, editLead.vehicle_segment || "4 Wheeler"))
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        Model {isLoadingEditModels && <CustomLoader variant="inline" className="ms-1" />}
                      </label>
                      <select
                        className="form-select"
                        value={editLead.model_id || ""}
                        disabled={!editLead.brand_id || isLoadingEditModels}
                        onChange={(e) => {
                          const mId = e.target.value;
                          const selectedM = editModels.find((m) => String(m.id) === String(mId));
                          const modelName = selectedM ? selectedM.name : "";
                          setEditLead({ ...editLead, model_id: mId, variant_id: "", model_variant: modelName, variant_price: "" });
                          fetchEditVariants(mId);
                        }}
                      >
                        <option value="">{editLead.brand_id ? "Select Model" : "Select Brand First"}</option>
                        {editModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">
                        Variant {isLoadingEditVariants && <CustomLoader variant="inline" className="ms-1" />}
                      </label>
                      <select
                        className="form-select"
                        value={editLead.variant_id || ""}
                        disabled={!editLead.model_id || isLoadingEditVariants}
                        onChange={(e) => {
                          const vId = e.target.value;
                          const selectedV = editVariants.find((v) => String(v.id) === String(vId));
                          const selectedM = editModels.find((m) => String(m.id) === String(editLead.model_id));
                          const modelName = selectedM ? selectedM.name : "";
                          const variantName = selectedV ? selectedV.name : "";
                          const vPrice = selectedV && selectedV.price ? selectedV.price : (selectedV?.on_road_price || "");
                          setEditLead({
                            ...editLead,
                            variant_id: vId,
                            model_variant: variantName ? `${modelName} ${variantName}`.trim() : modelName,
                            variant_price: vId ? (vPrice ? String(vPrice) : "") : "",
                          });
                        }}
                      >
                        <option value="">{editLead.model_id ? "Select Variant" : "Select Model First"}</option>
                        {editVariants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-12 mt-1">
                      <label className="form-label text-muted small">
                        Variant / Model Text Name <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        required
                        value={editLead.model_variant}
                        onChange={(e) => setEditLead({ ...editLead, model_variant: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">Inquiry Priority</label>
                      <select
                        className="form-select"
                        value={editLead.priority}
                        onChange={(e) => setEditLead({ ...editLead, priority: e.target.value })}
                      >
                        <option value="Hot">🔥 Hot</option>
                        <option value="Warm">☀️ Warm</option>
                        <option value="Cold">❄️ Cold</option>
                      </select>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">Purchase Timeline</label>
                      <select
                        className="form-select"
                        value={editLead.purchase_timeline}
                        onChange={(e) => setEditLead({ ...editLead, purchase_timeline: e.target.value })}
                      >
                        <option value="Immediate (Within 7 Days)">Immediate (Within 7 Days)</option>
                        <option value="15-30 Days">15-30 Days</option>
                        <option value="1-3 Months">1-3 Months</option>
                        <option value="Exploring / Later">Exploring / Later</option>
                      </select>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        Variant Price (₹) <span className="text-muted fw-normal">(Auto from Variant)</span>
                      </label>
                      <div className="input-group ui-box-11" title="Auto-filled from selected variant price">
                        <span className="input-group-text bg-light fw-bold">₹</span>
                        <input
                          type="number"
                          className="form-control fw-bold leads-input"
                          placeholder="Select Variant to auto-fill"
                          value={
                            editLead.variant_price ||
                            editVariants.find((v) => String(v.id) === String(editLead.variant_id))?.price ||
                            ""
                          }
                          disabled
                          readOnly
                          tabIndex={-1}
                        />
                        <span className="input-group-text bg-light text-muted" title="Locked">
                          <i className="bi bi-lock-fill"></i>
                        </span>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-bold small">
                        Budget (₹) <span className="text-muted fw-normal">(For Quotation Range)</span>
                      </label>
                      <div className="input-group">
                        <span className="input-group-text bg-light fw-bold">₹</span>
                        <input
                          type="number"
                          className="form-control fw-bold"
                          placeholder="e.g. 1200000"
                          min="0"
                          value={editLead.budget || ""}
                          onChange={(e) => setEditLead({ ...editLead, budget: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Tracking */}
                  <h6 className="text-dark fw-bold mb-3 pb-1 border-bottom border-secondary mt-4">
                    3. Tracking & Assignment
                  </h6>

                  <div className="row g-3">
                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">Inquiry Source</label>
                      <select
                        className="form-select"
                        value={editLead.source_id}
                        onChange={(e) => setEditLead({ ...editLead, source_id: e.target.value })}
                      >
                        <option value="">Choose Source</option>
                        {sources.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">Inquiry Status</label>
                      <select
                        className="form-select"
                        value={editLead.status_name || "New"}
                        onChange={(e) => setEditLead({ ...editLead, status_name: e.target.value })}
                      >
                        {STATIC_LEAD_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label text-dark fw-bold small">Assigned Executive</label>
                      {isSalesExecutive ? (
                        <input
                          type="text"
                          className="form-control bg-light text-dark fw-semibold"
                          value={editLead.assigned_user_name || selfAssignLabel || currentUser?.name || "Self"}
                          disabled
                          readOnly
                        />
                      ) : (
                        <select
                          className="form-select"
                          value={editLead.assigned_user_name}
                          onChange={(e) => setEditLead({ ...editLead, assigned_user_name: e.target.value })}
                        >
                          {executiveOptions.map((opt, idx) => (
                            <option key={`${opt}-${idx}`} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>

                <div className="modal-footer-custom d-flex justify-content-end gap-2 flex-shrink-0 border-top border-secondary border-opacity-10 leads-box-5">
                  <button
                    type="button"
                    className="btn btn-outline-custom"
                    onClick={() => setEditLead(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary d-inline-flex align-items-center gap-1"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? <CustomLoader variant="inline" /> : <i className="bi bi-check2"></i>}
                    <span>{isSubmitting ? "Updating..." : "Save Changes"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------------
            VIEW LEAD DETAILS MODAL
            ------------------------------------------------------------------ */}
        {viewLead && (
          <div className="modal-backdrop-custom">
            <div className="modal-dialog-custom leads-box-6" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header-custom d-flex justify-content-between align-items-center">
                <h5 className="modal-title-custom d-flex align-items-center gap-2 text-white mb-0 fs-5 fw-bold">
                  <i className="bi bi-person-badge text-info"></i> Customer Inquiry Profile
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setViewLead(null)}
                ></button>
              </div>

              <div className="modal-body-custom py-3">
                <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom border-secondary">
                  <div>
                    <h5 className="text-dark fw-bold mb-0">{viewLead.name}</h5>
                    <div className="d-flex align-items-center gap-2 mt-1">
                      <span className="text-muted small">
                        <i className="bi bi-house-door me-1 text-primary"></i>
                        {viewLead.city || viewLead.home_town ? `${viewLead.city || viewLead.home_town}${viewLead.state ? `, ${viewLead.state}` : ""}` : "Home Town not specified"}
                      </span>
                      {viewLead.posting && (
                        <span className="badge bg-light text-dark border extra-small">
                          <i className="bi bi-geo-alt-fill text-danger me-1"></i>
                          Posting: {viewLead.posting}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span
                      className={`badge ${viewLead.priority === "Hot"
                        ? "bg-danger-subtle text-danger"
                        : viewLead.priority === "Warm"
                          ? "bg-warning-subtle text-warning"
                          : "bg-info-subtle text-info"
                        }`}
                    >
                      {viewLead.priority} Priority
                    </span>
                    {renderLeadStatusBadge(viewLead.status_name || viewLead.status?.name || "New")}
                  </div>
                </div>

                <div className="row g-2 mb-3">
                  <div className="col-6">
                    <span className="text-muted small d-block">Phone Number</span>
                    <strong className="text-dark">{viewLead.phone}</strong>
                  </div>
                  <div className="col-6">
                    <span className="text-muted small d-block">Email Address</span>
                    <strong className="text-dark">{viewLead.email || "N/A"}</strong>
                  </div>
                  <div className="col-6 mt-2">
                    <span className="text-muted small d-block">Home Town</span>
                    <strong className="text-dark">{viewLead.city || viewLead.home_town || "N/A"}</strong>
                  </div>
                  <div className="col-6 mt-2">
                    <span className="text-muted small d-block">Posting Location</span>
                    <strong className="text-dark">{viewLead.posting || "N/A"}</strong>
                  </div>
                  <div className="col-6 mt-2">
                    <span className="text-muted small d-block">Vehicle Inquired</span>
                    <strong className="text-info">{viewLead.model_variant}</strong>
                  </div>
                  <div className="col-6 mt-2">
                    <span className="text-muted small d-block">Birth Date</span>
                    <strong className="text-dark d-flex align-items-center gap-1">
                      {viewLead.birth_date ? formatDateDDMMYYYY(viewLead.birth_date) : "-"}
                      {viewLead.is_birthday_today && (
                        <span className="badge bg-danger-subtle text-danger small">🎂 Today!</span>
                      )}
                    </strong>
                  </div>
                  <div className="col-6 mt-2">
                    <span className="text-muted small d-block">Anniversary Date</span>
                    <strong className="text-dark d-flex align-items-center gap-1">
                      {viewLead.anniversary_date ? formatDateDDMMYYYY(viewLead.anniversary_date) : "-"}
                      {viewLead.is_anniversary_today && (
                        <span className="badge bg-primary-subtle text-primary small">💐 Today!</span>
                      )}
                    </strong>
                  </div>
                  <div className="col-6 mt-2">
                    <span className="text-muted small d-block">Brand / Segment</span>
                    <strong className="text-dark">{viewLead.brand?.name || viewLead.brand_name || viewLead.vehicle_segment}</strong>
                  </div>
                  <div className="col-6 mt-2">
                    <span className="text-muted small d-block">Pipeline Stage / Status</span>
                    <div className="mt-1">{renderLeadStatusBadge(viewLead.status_name || viewLead.status?.name || "New")}</div>
                  </div>
                  <div className="col-6 mt-2">
                    <span className="text-muted small d-block">Assigned Executive</span>
                    <strong className="text-dark">{viewLead.assigned_to_display || viewLead.assigned_user?.name || viewLead.assigned_user_name || "-"}</strong>
                  </div>
                  <div className="col-6 mt-2">
                    <span className="text-muted small d-block">Assigned By</span>
                    <strong className="text-dark">{viewLead.assigned_by_display || viewLead.assigned_by_user?.name || "-"}</strong>
                  </div>
                </div>

                {/* Assignment History Section */}
                <div className="mt-4 pt-3 border-top">
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <h6 className="text-dark fw-bold mb-0 small">
                      <i className="bi bi-clock-history text-warning me-1"></i> Assignment History
                    </h6>
                    <span className="badge bg-secondary-subtle text-dark small border">
                      {leadAssignmentHistory.length} {leadAssignmentHistory.length === 1 ? "Record" : "Records"}
                    </span>
                  </div>

                  {isLoadingHistory ? (
                    <div className="text-center py-3 text-muted small">
                      <CustomLoader variant="inline" className="me-2" />
                      Loading history...
                    </div>
                  ) : leadAssignmentHistory.length === 0 ? (
                    <div className="text-muted small py-3 px-3 rounded-2 text-center leads-box-7">
                      No reassignment history recorded yet.
                    </div>
                  ) : (
                    <div className="d-flex flex-column gap-2 ui-box-maxh-180">
                      {leadAssignmentHistory.map((hist) => (
                        <div
                          key={hist.id}
                          className="p-3 rounded-2 shadow-sm leads-box-8"
                        >
                          <div className="d-flex align-items-center justify-content-between">
                            <span className="fw-bold small leads-text-2">
                              <i className="bi bi-person-check text-primary me-1"></i>
                              {hist.assign_to_name || "Unassigned"}
                            </span>
                            <span className="text-muted ui-text-fs-11">
                              {new Date(hist.created_at).toLocaleString()}
                            </span>
                          </div>
                          <div className="d-flex align-items-center justify-content-between mt-2 pt-1 border-top leads-box-9">
                            <span className="text-muted ui-note-fs-12">
                              By: <strong className="leads-text-2">{hist.assign_by_name || "System"}</strong>
                            </span>
                            {hist.remarks && (
                              <span className="badge bg-light text-dark border ui-text-fs-11">
                                {hist.remarks}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Follow-Up Interaction History */}
                <div className="mt-4 pt-3 border-top">
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <h6 className="text-dark fw-bold mb-0 small">
                      <i className="bi bi-telephone-outbound-fill text-primary me-1"></i> Follow-Up Interaction History
                    </h6>
                    <span className="badge bg-primary-subtle text-primary small border">
                      {leadFollowUpHistory.length} {leadFollowUpHistory.length === 1 ? "Call Log" : "Call Logs"}
                    </span>
                  </div>

                  {isLoadingFollowUps ? (
                    <div className="text-center py-3 text-muted small">
                      <CustomLoader variant="inline" className="me-2" />
                      Loading follow-ups...
                    </div>
                  ) : leadFollowUpHistory.length === 0 ? (
                    <div className="text-muted small py-3 px-3 rounded-2 text-center leads-box-7">
                      No follow-up interaction logged yet for this lead.
                    </div>
                  ) : (
                    <div className="d-flex flex-column gap-2 leads-box-10">
                      {leadFollowUpHistory.map((fu) => (
                        <div
                          key={fu.id}
                          className="p-3 rounded-2 shadow-sm leads-box-8"
                        >
                          <div className="d-flex align-items-center justify-content-between">
                            <span className="fw-bold small leads-text-2">
                              <i className="bi bi-telephone-forward text-success me-1"></i>
                              {fu.type || "-"}: <span className="badge bg-info-subtle text-info border ms-1">{fu.status || "Follow-up"}</span>
                            </span>
                            <span className="text-muted ui-text-fs-11">
                              {fu.follow_up_date} {fu.follow_up_time ? `• ${fu.follow_up_time}` : ""}
                            </span>
                          </div>
                          {fu.notes && (
                            <div className="small mt-2 p-2 rounded leads-box-11">
                              {fu.notes}
                            </div>
                          )}
                          <div className="d-flex align-items-center justify-content-between mt-2 pt-1 border-top text-muted leads-box-12">
                            <span>Logged by: <strong className="leads-text-2">{fu.user_name || fu.user?.name || "Rep"}</strong></span>
                            {fu.next_follow_up_date && (
                              <span className="text-warning-emphasis fw-semibold">
                                <i className="bi bi-calendar-event me-1"></i>
                                Next: {fu.next_follow_up_date} {fu.next_follow_up_time || ""}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Quotations History Section */}
                <div className="mt-4 pt-3 border-top">
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <h6 className="text-dark fw-bold mb-0 small">
                      <i className="bi bi-file-earmark-spreadsheet-fill text-info me-1"></i> Customer Quotations Sent
                    </h6>
                    <span className="badge bg-info-subtle text-info small border">
                      {leadQuotationsHistory.length} {leadQuotationsHistory.length === 1 ? "Quote" : "Quotes"}
                    </span>
                  </div>

                  {isLoadingLeadQuotations ? (
                    <div className="text-center py-3 text-muted small">
                      <CustomLoader variant="inline" className="me-2" />
                      Loading quotations...
                    </div>
                  ) : leadQuotationsHistory.length === 0 ? (
                    <div className="text-muted small py-3 px-3 rounded-2 text-center leads-box-7">
                      No quotation generated yet for this lead.
                    </div>
                  ) : (
                    <div className="d-flex flex-column gap-2 ui-box-maxh-180">
                      {leadQuotationsHistory.map((q) => (
                        <div
                          key={q.id}
                          className="p-3 rounded-2 shadow-sm leads-box-8"
                        >
                          <div className="d-flex align-items-center justify-content-between">
                            <span className="fw-bold small leads-text-2">
                              <i className="bi bi-file-earmark-text text-info me-1"></i>
                              {q.quotation_number || `#Q-${q.id}`}
                            </span>
                            <span className="text-success fw-bold ui-box-fs-13-3">
                              ₹{Number(
                                q.grand_total ||
                                q.total_amount ||
                                q.final_price ||
                                q.total ||
                                q.subtotal ||
                                (Array.isArray(q.items) && q.items.length
                                  ? q.items.reduce((s, it) => s + (Number(it.total) || Number(it.unit_price || 0) * Number(it.quantity || 1) - Number(it.discount || 0)), 0)
                                  : 0)
                              ).toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="d-flex align-items-center justify-content-between mt-2 pt-1 border-top text-muted leads-box-12">
                            <span>Status: <strong className="text-capitalize leads-text-2">{q.status || "Draft"}</strong></span>
                            <span>{q.quotation_date || (q.created_at ? formatDateDDMMYYYY(q.created_at) : "-")}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="modal-footer-custom d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-outline-custom"
                    onClick={() => setViewLead(null)}
                  >
                    Close
                  </button>
                  <Link
                    href={`/admin/leads/${viewLead.id}`}
                    className="btn btn-outline-primary d-inline-flex align-items-center gap-1"
                    onClick={() => setViewLead(null)}
                  >
                    <i className="bi bi-person-lines-fill me-1"></i>
                    <span>Full 360 Profile</span>
                  </Link>
                </div>
                <div className="d-flex gap-2">
                  {!isLeadBookingDone(viewLead, convertedLeadIds) && (
                    <button
                      type="button"
                      className="btn btn-outline-success d-inline-flex align-items-center gap-1"
                      onClick={() => {
                        const cur = viewLead;
                        setViewLead(null);
                        handleOpenFollowUpModal(cur);
                      }}
                    >
                      <i className="bi bi-telephone-plus-fill me-1"></i>
                      <span>Log Call</span>
                    </button>
                  )}
                  <Link
                    href={`/admin/quotation/create?lead_id=${viewLead.id}`}
                    className="btn btn-primary d-inline-flex align-items-center gap-1"
                  >
                    <i className="bi bi-file-earmark-spreadsheet-fill me-1"></i>
                    <span>Send Quotation</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------------
            DELETE CONFIRMATION MODAL
            ------------------------------------------------------------------ */}
        {deleteTarget && (
          <div className="modal-backdrop-custom">
            <div className="modal-dialog-custom ui-box-maxw-450" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header-custom">
                <h5 className="modal-title-custom text-danger">
                  <i className="bi bi-exclamation-triangle-fill text-danger me-1"></i> Delete Customer Inquiry
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setDeleteTarget(null)}
                ></button>
              </div>

              <div className="modal-body-custom">
                <p className="text-dark mb-0">
                  Are you sure you want to delete lead for <strong>&quot;{deleteTarget.name}&quot;</strong>?
                </p>
              </div>

              <div className="modal-footer-custom">
                <button
                  type="button"
                  className="btn btn-outline-custom"
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={isPending("deleteLead")}
                  onClick={(e) => run("deleteLead", () => handleDeleteSubmit(e))}
                >
                  {isPending("deleteLead") && <CustomLoader variant="inline" className="me-1" />}
                  Delete Inquiry
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------------
            BULK ASSIGN EXECUTIVE MODAL
            ------------------------------------------------------------------ */}
        {showBulkAssignModal && (
          <div className="modal-backdrop-custom">
            <div
              className="modal-dialog-custom ui-box-maxw-480"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header-custom d-flex justify-content-between align-items-center">
                <h5 className="modal-title-custom d-flex align-items-center gap-2 text-white mb-0 fs-5 fw-bold">
                  <i className="bi bi-person-check-fill text-info"></i> Bulk Assign Executives
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowBulkAssignModal(false)}
                ></button>
              </div>

              <div className="modal-body-custom py-3">
                <div
                  className="p-3 mb-3 rounded-2 dark-selection-box ui-box-bg-bordered dark-surface"
                >
                  <span className="small ui-label-color">
                    Assigning <strong className="leads-strong">{selectedLeadIds.length}</strong> selected customer {selectedLeadIds.length === 1 ? "lead" : "leads"} to sales representative.
                  </span>
                </div>

                <div>
                  <label className="form-label text-dark fw-bold small">
                    Choose Sales Executive <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select"
                    value={bulkAssignUser}
                    onChange={(e) => setBulkAssignUser(e.target.value)}
                    autoFocus
                  >
                    <option value="">-- Choose Sales Executive --</option>
                    {usersList.length > 0 ? (
                      usersList.map((user, idx) => (
                        <option key={user.id ? `${user.id}-${idx}` : `user-${idx}`} value={user.id}>
                          {user.name} {user.role ? `(${user.role})` : ""}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="David Miller (Sales Executive)">David Miller (Sales Executive)</option>
                        <option value="Alexander Vance (Sales Director)">Alexander Vance (Sales Director)</option>
                        <option value="Rajesh Kumar (Sales Executive)">Rajesh Kumar (Sales Executive)</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div className="modal-footer-custom d-flex justify-content-end gap-2 pt-2">
                <button
                  type="button"
                  className="btn btn-outline-custom"
                  onClick={() => setShowBulkAssignModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary d-inline-flex align-items-center gap-1"
                  disabled={!bulkAssignUser || isSubmitting}
                  onClick={handleBulkAssignSubmit}
                >
                  {isSubmitting ? <CustomLoader variant="inline" /> : <i className="bi bi-check2"></i>}
                  <span>{isSubmitting ? "Assigning..." : `Assign ${selectedLeadIds.length} Inquiries`}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------------
            BULK DELETE CONFIRMATION MODAL
            ------------------------------------------------------------------ */}
        {showBulkDeleteModal && (
          <div className="modal-backdrop-custom">
            <div
              className="modal-dialog-custom ui-box-maxw-450"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header-custom">
                <h5 className="modal-title-custom text-danger">
                  <i className="bi bi-exclamation-triangle-fill text-danger me-1"></i> Delete Selected Inquiries
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowBulkDeleteModal(false)}
                ></button>
              </div>

              <div className="modal-body-custom">
                <p className="text-dark mb-0">
                  Are you sure you want to permanently delete <strong>{selectedLeadIds.length}</strong> selected lead {selectedLeadIds.length === 1 ? "record" : "records"}? This action cannot be reversed.
                </p>
              </div>

              <div className="modal-footer-custom">
                <button
                  type="button"
                  className="btn btn-outline-custom"
                  onClick={() => setShowBulkDeleteModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={isSubmitting}
                  onClick={handleBulkDeleteSubmit}
                >
                  {isSubmitting && <CustomLoader variant="inline" className="me-1" />}{isSubmitting ? "Deleting..." : `Delete ${selectedLeadIds.length} Inquiries`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Convert Inquiry to Deal Modal */}
        {convertDealTarget && (
          <ConvertDealModal
            isOpen={Boolean(convertDealTarget)}
            lead={convertDealTarget}
            onClose={() => setConvertDealTarget(null)}
            onSuccess={(convertedId) => {
              setConvertedLeadIds((prev) => [...prev, convertedId]);
              fetchLeads();
            }}
            showToast={showToast}
          />
        )}

        {/* ------------------------------------------------------------------
            SMART IMPORT LEADS MODAL WITH COLUMN / FIELD MAPPING
            ------------------------------------------------------------------ */}
        <LeadImportModal
          isOpen={showImportModal}
          onClose={() => setShowImportModal(false)}
          onSuccess={() => {
            fetchLeads();
          }}
          apiUrl={API_URL}
          usersList={usersList}
          sources={sources}
          brands={brands}
          statuses={statuses}
          showToast={showToast}
        />

        {/* ------------------------------------------------------------------
            LOG CALL INTERACTION MODAL (Matches user's screenshot exactly)
            ------------------------------------------------------------------ */}
        {showFollowUpModal && (
          <div className="modal-backdrop-custom">
            <div className="modal-dialog-custom modal-lg" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header-custom d-flex justify-content-between align-items-center">
                <h5 className="modal-title-custom text-white mb-0 fs-5 fw-bold d-flex align-items-center gap-2">
                  <i className="bi bi-telephone-outbound-fill text-primary"></i> Log Call Interaction
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowFollowUpModal(false)}
                ></button>
              </div>

              <form onSubmit={handleFollowUpSubmit}>
                <div className="modal-body-custom">
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        Customer Name <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={followUpForm.customer}
                        onChange={(e) => setFollowUpForm({ ...followUpForm, customer: e.target.value })}
                        required
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        Phone Number <span className="text-danger">*</span>
                      </label>
                      <input
                        type="tel"
                        className="form-control"
                        value={followUpForm.phone}
                        onChange={(e) => setFollowUpForm({ ...followUpForm, phone: e.target.value })}
                        required
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        Status <span className="text-danger">*</span>
                      </label>
                      <select
                        className="form-select"
                        value={followUpForm.outcome}
                        onChange={(e) => {
                          const val = e.target.value;
                          const isNeg = val.toLowerCase().includes("negotiation");
                          if (!isRecordingEligibleStatus(val)) {
                            setFollowUpRecordingFile(null);
                          }
                          setFollowUpForm({
                            ...followUpForm,
                            outcome: val,
                            request_discount: isNeg ? followUpForm.request_discount : false,
                          });
                        }}
                        required
                      >
                        <option value="">Select Status</option>
                        {MANUAL_FOLLOW_UP_STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        <i className="bi bi-calendar-event me-1 text-primary"></i> Follow Up Date <span className="text-danger">*</span>
                      </label>
                      <DateInput
                        className="form-control"
                        min={getTodayDate()}
                        value={followUpForm.follow_up_date || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          const today = getTodayDate();
                          const nowTime = getCurrentTimeHHMM();
                          const nextFollowDate = val && val < today ? today : val;
                          let nextFollowTime = followUpForm.follow_up_time;
                          if (nextFollowDate === today && nextFollowTime && toTimeInputValue(nextFollowTime, nowTime) < nowTime) {
                            nextFollowTime = nowTime;
                          }
                          setFollowUpForm({ ...followUpForm, follow_up_date: nextFollowDate, follow_up_time: nextFollowTime });
                        }}
                        required
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        <i className="bi bi-clock me-1 text-primary"></i> Follow Up Time <span className="text-danger">*</span>
                      </label>
                      <input
                        type="time"
                        className="form-control"
                        min={followUpForm.follow_up_date === getTodayDate() ? getCurrentTimeHHMM() : undefined}
                        onClick={(e) => {
                          try {
                            e.target.showPicker?.();
                          } catch (err) { }
                        }}
                        value={toTimeInputValue(followUpForm.follow_up_time, getCurrentTimeHHMM())}
                        onChange={(e) => {
                          const val = e.target.value;
                          const nowTime = getCurrentTimeHHMM();
                          if (followUpForm.follow_up_date === getTodayDate() && val && val < nowTime) {
                            showToast("Follow Up Time cannot be earlier than current time.", "warning");
                            setFollowUpForm({ ...followUpForm, follow_up_time: nowTime });
                            return;
                          }
                          setFollowUpForm({ ...followUpForm, follow_up_time: val });
                        }}
                        required
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        <i className="bi bi-calendar-plus me-1 text-success"></i> Next Follow Up Date
                      </label>
                      <DateInput
                        className="form-control"
                        min={followUpForm.follow_up_date && followUpForm.follow_up_date > getTodayDate() ? followUpForm.follow_up_date : getTodayDate()}
                        onClick={(e) => {
                          try {
                            e.target.showPicker?.();
                          } catch (err) { }
                        }}
                        value={followUpForm.next_follow_up_date || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          const today = getTodayDate();
                          const nowTime = getCurrentTimeHHMM();
                          const minDate = followUpForm.follow_up_date && followUpForm.follow_up_date > today ? followUpForm.follow_up_date : today;
                          const resolvedDate = val && val < minDate ? minDate : val;
                          let resolvedNextTime = followUpForm.next_follow_up_time;
                          const currentNextTime = toTimeInputValue(resolvedNextTime, "10:00");
                          if (resolvedDate === today && currentNextTime < nowTime) {
                            resolvedNextTime = nowTime;
                          }
                          const followTimeVal = toTimeInputValue(followUpForm.follow_up_time, nowTime);
                          if (resolvedDate && resolvedDate === followUpForm.follow_up_date && toTimeInputValue(resolvedNextTime, nowTime) < followTimeVal) {
                            resolvedNextTime = followTimeVal;
                          }
                          setFollowUpForm({ ...followUpForm, next_follow_up_date: resolvedDate, next_follow_up_time: resolvedNextTime });
                        }}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        <i className="bi bi-alarm me-1 text-success"></i> Next Follow Up Time
                      </label>
                      <input
                        type="time"
                        className="form-control"
                        min={(() => {
                          const today = getTodayDate();
                          const nowTime = getCurrentTimeHHMM();
                          let minT = followUpForm.next_follow_up_date === today ? nowTime : "";
                          if (followUpForm.next_follow_up_date && followUpForm.next_follow_up_date === followUpForm.follow_up_date) {
                            const fTime = toTimeInputValue(followUpForm.follow_up_time, nowTime);
                            if (!minT || fTime > minT) minT = fTime;
                          }
                          return minT || undefined;
                        })()}
                        onClick={(e) => {
                          try {
                            e.target.showPicker?.();
                          } catch (err) { }
                        }}
                        value={toTimeInputValue(followUpForm.next_follow_up_time, followUpForm.next_follow_up_date === getTodayDate() ? getCurrentTimeHHMM() : "10:00")}
                        onChange={(e) => {
                          const val = e.target.value;
                          const today = getTodayDate();
                          const nowTime = getCurrentTimeHHMM();
                          let minT = followUpForm.next_follow_up_date === today ? nowTime : "";
                          if (followUpForm.next_follow_up_date && followUpForm.next_follow_up_date === followUpForm.follow_up_date) {
                            const fTime = toTimeInputValue(followUpForm.follow_up_time, nowTime);
                            if (!minT || fTime > minT) minT = fTime;
                          }
                          if (minT && val && val < minT) {
                            showToast("Next Follow Up Time cannot be earlier than current time.", "warning");
                            setFollowUpForm({ ...followUpForm, next_follow_up_time: minT });
                            return;
                          }
                          setFollowUpForm({ ...followUpForm, next_follow_up_time: val });
                        }}
                      />
                    </div>

                    {isRecordingEligibleStatus(followUpForm.outcome) && (
                      <div className="col-12">
                        <label className="form-label text-dark fw-semibold small">
                          <i className="bi bi-mic-fill text-primary me-1"></i>
                          Call Recording Audio (Optional)
                        </label>
                        <div className="d-flex align-items-center gap-2">
                          <input
                            type="file"
                            className="form-control"
                            accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.amr,.3gp,.3gpp,.webm,.mp4,.mpeg,.mpga,.flac,.wma"
                            onChange={(e) => setFollowUpRecordingFile(e.target.files?.[0] || null)}
                          />
                          {followUpRecordingFile && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger flex-shrink-0"
                              onClick={() => setFollowUpRecordingFile(null)}
                              title="Remove selected audio"
                            >
                              <i className="bi bi-x-lg"></i>
                            </button>
                          )}
                        </div>
                        {followUpRecordingFile && (
                          <div className="form-text text-success small">
                            <i className="bi bi-file-earmark-music me-1"></i>
                            Selected: {followUpRecordingFile.name} ({(followUpRecordingFile.size / 1024 / 1024).toFixed(2)} MB)
                          </div>
                        )}
                      </div>
                    )}

                    <div className="col-12">
                      <label className="form-label text-dark fw-semibold small">Call Notes & Conversation Summary <span className="text-danger">*</span></label>
                      <textarea
                        className="form-control"
                        rows="3"
                        placeholder="Detail customer reaction, accessories requested, or loan requirements..."
                        value={followUpForm.notes}
                        onChange={(e) => setFollowUpForm({ ...followUpForm, notes: e.target.value })}
                        required
                      ></textarea>
                    </div>
                  </div>
                </div>

                <div className="modal-footer-custom d-flex justify-content-end gap-2">
                  <button type="button" className="btn btn-outline-custom" onClick={() => setShowFollowUpModal(false)}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-success d-inline-flex align-items-center gap-1 leads-btn-2"
                    disabled={isSubmittingFollowUp}
                  >
                    {isSubmittingFollowUp ? (
                      <>
                        <CustomLoader variant="inline" className="me-1" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <i className="bi bi-check-circle me-1"></i> Save Interaction
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Sweet Alert Confirmation Modal for Permanent Delete */}
        {permanentDeleteTarget && (
          <div
            className="modal fade show d-block ui-box-bg-8"
            onClick={() => !isDeletingPermanent && setPermanentDeleteTarget(null)}
          >
            <div
              className="modal-dialog modal-dialog-centered ui-box-maxw-420"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
                <div className="modal-body p-4 text-center">
                  <div
                    className="d-inline-flex align-items-center justify-content-center rounded-circle mb-3 shadow-xs ui-box-size-64-bg"
                  >
                    <i className="bi bi-exclamation-triangle-fill fs-2"></i>
                  </div>
                  <h5 className="modal-title fw-bold text-dark mb-2">Delete Permanently?</h5>
                  <p className="text-muted small mb-0 px-2 ui-text-2">
                    Are you sure you want to permanently delete lead <strong>&quot;{permanentDeleteTarget.name}&quot;</strong>? This record will be deleted forever and <strong>cannot be restored</strong>. All associated follow-ups and quotations will also be permanently removed.
                  </p>
                </div>
                <div className="modal-footer border-0 p-3 bg-light d-flex gap-2 justify-content-center">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary px-3 py-1.5 rounded-pill fw-medium"
                    onClick={() => setPermanentDeleteTarget(null)}
                    disabled={isDeletingPermanent}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger px-4 py-1.5 rounded-pill fw-semibold shadow-sm"
                    onClick={handlePermanentDelete}
                    disabled={isDeletingPermanent}
                  >
                    {isDeletingPermanent ? (
                      <>
                        <CustomLoader variant="inline" className="me-1" />
                        <span>Deleting...</span>
                      </>
                    ) : (
                      <>
                        <i className="bi bi-trash3-fill me-1"></i>
                        <span>Yes, Delete Forever</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* ------------------------------------------------------------------
            DUPLICATE PHONE NUMBER CONFIRMATION POPUP MODAL
            ------------------------------------------------------------------ */}
        {duplicateLeadInfo && (
          <div className="modal-backdrop-custom leads-box-13">
            <div
              className="modal-dialog-custom bg-white rounded-4 shadow-lg border overflow-hidden leads-box-14"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="modal-header-custom d-flex justify-content-between align-items-center leads-box-15"
              >
                <h5 className="modal-title-custom d-flex align-items-center gap-2 text-white mb-0 fs-6 fw-bold">
                  <i className="bi bi-exclamation-triangle-fill fs-5 ui-text-color"></i>
                  <span>{duplicateLeadInfo.in_trash ? "Inquiry Already Exists in Trash" : "Inquiry Already Exists"}</span>
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => {
                    setDuplicateLeadInfo(null);
                    setPendingDuplicateSubmit(false);
                  }}
                ></button>
              </div>

              <div className="modal-body-custom p-4">
                <p className="text-muted small mb-3">
                  {duplicateLeadInfo.in_trash ? (
                    <>
                      This mobile number (<strong className="text-dark">{duplicateLeadInfo.phone || formData.phone}</strong>) is already registered in a deleted lead currently in <strong>Trash</strong>:
                    </>
                  ) : (
                    <>
                      This mobile number (<strong className="text-dark">{duplicateLeadInfo.phone || formData.phone}</strong>) is already registered in Inquiries Pipeline:
                    </>
                  )}
                </p>

                <div
                  className="rounded-3 p-3 mb-3 border leads-box-16"
                >
                  <div className="row g-2 small">
                    <div className="col-4 text-muted fw-semibold">Name :</div>
                    <div className="col-8 text-dark fw-bold">{duplicateLeadInfo.name || "-"}</div>

                    <div className="col-4 text-muted fw-semibold">Model :</div>
                    <div className="col-8 text-dark fw-semibold">
                      {duplicateLeadInfo.model_name || duplicateLeadInfo.brand_name || "-"}
                    </div>

                    <div className="col-4 text-muted fw-semibold">Variant :</div>
                    <div className="col-8 text-dark fw-semibold">
                      {duplicateLeadInfo.variant_name || duplicateLeadInfo.model_variant || "-"}
                    </div>

                    <div className="col-4 text-muted fw-semibold">Assign To :</div>
                    <div className="col-8 fw-bold leads-box-17">
                      {duplicateLeadInfo.assigned_to_name || "Unassigned"}
                    </div>
                  </div>
                </div>

                {duplicateLeadInfo.in_trash ? (
                  <div
                    className="text-center fw-semibold py-2 px-3 rounded-3 border small leads-box-18"
                  >
                    Please restore this lead or permanently delete it from Trash before adding this number again.
                  </div>
                ) : (
                  <div
                    className="text-center fw-bold py-2 px-3 rounded-3 border small leads-box-19"
                  >
                    Do you still want to create this lead?
                  </div>
                )}
              </div>

              <div className="modal-footer-custom d-flex justify-content-end gap-2 px-4 py-3 bg-light border-top">
                <button
                  type="button"
                  className="btn btn-outline-custom fw-semibold px-4"
                  onClick={() => {
                    const wasTrash = Boolean(duplicateLeadInfo?.in_trash);
                    setDuplicateLeadInfo(null);
                    setConfirmedDuplicatePhone("");
                    setPendingDuplicateSubmit(false);
                    if (!wasTrash) {
                      setShowAddModal(false);
                      setAddModels([]);
                      setAddVariants([]);
                      setFormData({
                        name: "",
                        email: "",
                        phone: "",
                        city: "",
                        posting: "",
                        state: "",
                        birth_date: "",
                        anniversary_date: "",
                        vehicle_segment: "",
                        brand_id: "",
                        model_id: "",
                        variant_id: "",
                        model_variant: "",
                        priority: "",
                        purchase_timeline: "Immediate (Within 7 Days)",
                        variant_price: "",
                        budget: "",
                        source_id: "",
                        status_id: "",
                        status_name: "New",
                        assigned_user_name: "",
                      });
                      router.push(getLeadsBaseHref());
                    }
                  }}
                >
                  {duplicateLeadInfo.in_trash ? "Close" : "No"}
                </button>
                {!duplicateLeadInfo.in_trash && (
                  <button
                    type="button"
                    className="btn btn-primary fw-semibold px-4"
                    disabled={isSubmitting}
                    onClick={async () => {
                      const cleanPhone = (formData.phone || "").trim().replace(/\D/g, "");
                      setConfirmedDuplicatePhone(cleanPhone);
                      setDuplicateLeadInfo(null);
                      const shouldSubmitNow = pendingDuplicateSubmit;
                      setPendingDuplicateSubmit(false);
                      if (shouldSubmitNow && cleanPhone.length === 10) {
                        await createLeadRecord(cleanPhone);
                      }
                    }}
                  >
                    Yes
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}



