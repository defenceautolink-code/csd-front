"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import axios from "axios";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import { hasPermission, normalizeRole } from "@/utils/auth";
import Pagination from "@/components/common/Pagination";
import discountApprovalApi from "@/services/discountApprovalApi";
import { logActivity } from "@/utils/activityLogger";
import ConvertDealModal from "@/app/admin/leads/ConvertDealModal";
import {
  FOLLOW_UP_STATUS_OPTIONS,
  MANUAL_FOLLOW_UP_STATUS_OPTIONS,
  isRecordingEligibleStatus,
  normalizeFollowUpOutcomeFilter,
  getCurrentTimeHHMM,
  toTimeInputValue,
  extractApiErrorMessage,
  isLeadBookingDone,
} from "@/utils/followUpOptions";
import CustomLoader from "@/components/common/CustomLoader";
import useAsyncAction from "@/utils/useAsyncAction";
import DateInput from "@/components/common/DateInput";
import { formatDateDDMMYYYY } from "@/utils/dateFormat";

const countLeadHistoryEntries = (followUps) => {
  const seenQuotes = new Set();
  return followUps.filter((followUp) => {
    const isQuote =
      (followUp.type || "").toLowerCase().includes("quotation") ||
      (followUp.status || "").toLowerCase().includes("quotation") ||
      (followUp.outcome || "").toLowerCase().includes("quotation") ||
      Boolean(followUp.quotation_id);

    if (!isQuote) return true;

    const match = followUp.notes ? followUp.notes.match(/#[A-Za-z0-9-]+/) : null;
    const key = followUp.quotation_id
      ? String(followUp.quotation_id)
      : (match ? match[0] : `${followUp.follow_up_date}_quote`);
    if (seenQuotes.has(key)) return false;
    seenQuotes.add(key);
    return true;
  }).length;
};

export default function FollowUpPage() {
  const { run, isPending } = useAsyncAction();
  const { showToast } = useToast();
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    const user = localStorage.getItem("user");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user) setCurrentUser(JSON.parse(user));
  }, []);

  const can = (permission) => hasPermission(permission, currentUser);
  const roleNorm = normalizeRole(currentUser?.role);
  const isSuperAdmin = roleNorm === "super_admin" || roleNorm === "admin";

  const getLeadProfileHref = (leadId) => {
    if (!leadId) return "#";
    let userObj = currentUser;
    if (!userObj && typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("user");
        if (stored) userObj = JSON.parse(stored);
      } catch (e) {
        // ignore
      }
    }
    const r = userObj ? normalizeRole(userObj.role) : "";
    if (r === "sales_executive" || r === "sales" || r === "executive") {
      return `/sales-executive/leads/${leadId}?from=follow-up`;
    }
    if (r === "sales_manager" || r === "manager") {
      return `/sales-manager/leads/${leadId}?from=follow-up`;
    }
    return `/admin/leads/${leadId}?from=follow-up`;
  };

  const getFollowUpDiscountInfo = (item) => {
    // Only display discount badge on follow-up interactions where discount was actually requested
    if (!item.is_discount_requested && !item.discount_amount) {
      return null;
    }

    const leadId = item.lead_id;
    const matchingLead = (leadsList || []).find((l) => Number(l.id) === Number(leadId)) || item.rawLead;
    const localDisc = leadId ? discountApprovalApi.getLeadApprovalStatus(leadId) : null;

    let status = null;
    const leadStatusName = matchingLead?.status_name || matchingLead?.status?.name || item.rawLead?.status_name || "";
    const rawDiscStatus = matchingLead?.discount_approval_status || item.rawLead?.discount_approval_status;

    if (rawDiscStatus && rawDiscStatus !== "none") {
      status = rawDiscStatus;
    } else if (leadStatusName.toLowerCase().includes("approved")) {
      status = "approved";
    } else if (leadStatusName.toLowerCase().includes("rejected")) {
      status = "rejected";
    } else if (leadStatusName.toLowerCase().includes("pending")) {
      status = "pending";
    } else if (localDisc && localDisc.status) {
      status = localDisc.status;
    } else {
      status = "pending";
    }

    if (!status || status === "none") return null;

    const amount = Number(
      matchingLead?.approved_discount ||
      matchingLead?.requested_discount ||
      item.discount_amount ||
      item.rawLead?.approved_discount ||
      item.rawLead?.requested_discount ||
      localDisc?.discount_amount ||
      0
    );

    return { status, amount };
  };

  const [activeTab, setActiveTab] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlStart = params.get("start_date") || params.get("from_date");
      const urlEnd = params.get("end_date") || params.get("to_date");
      const urlOutcome = params.get("outcome");
      const urlTab = params.get("tab");
      const urlLeadId = params.get("lead_id");
      const urlCustomerName = params.get("customer_name") || "";
      const urlPhone = params.get("phone") || "";
      const urlVehicle = params.get("vehicle") || "";
      const urlOpenLog = params.get("open_log") === "1";
      if (urlStart) setStartDate(urlStart);
      if (urlEnd) setEndDate(urlEnd);
      if (urlOutcome) setOutcomeFilter(normalizeFollowUpOutcomeFilter(urlOutcome));
      if (urlTab) setActiveTab(urlTab);
      if (urlOpenLog && urlLeadId) {
        setSelectedLead(urlCustomerName || null);
        setCallLog({
          lead_id: Number(urlLeadId) || urlLeadId,
          customer: urlCustomerName,
          phone: urlPhone,
          vehicle: urlVehicle,
          outcome: "",
          interaction_date: getTodayDate(),
          interaction_time: getCurrentTimeHHMM(),
          nextDate: "",
          type: "",
          nextTime: "10:00",
          notes: "",
          request_discount: false,
          discount_amount: "",
          proposed_price: "",
          discount_reason: "",
        });
        setIsCustomerLocked(true);
        setShowLogModal(true);
      }
    }
  }, []);
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const [recordView, setRecordView] = useState("active"); // "active" | "trash"
  const [viewHistoryCustomer, setViewHistoryCustomer] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [isCustomerLocked, setIsCustomerLocked] = useState(false);

  const getTodayDate = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  const getCurrentTimeFormatted = () => {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true });
  };

  const [activeActionMenuId, setActiveActionMenuId] = useState(null);
  const [showLogModal, setShowLogModal] = useState(false);
  const [selectedLead, setSelectedLead] = useState(null);

  // Close 3-dots action menu on outside click
  useEffect(() => {
    const handleOutsideClick = () => setActiveActionMenuId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);

  useEffect(() => {
    const handleUpdate = () => {
      fetchFollowUps(currentPage, perPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter);
      axios.get(`${API_URL}/leads`).then((res) => {
        if (res.data?.data && Array.isArray(res.data.data)) {
          setLeadsList(res.data.data);
        }
      }).catch(() => { });
    };
    window.addEventListener("csd_approvals_updated", handleUpdate);
    return () => window.removeEventListener("csd_approvals_updated", handleUpdate);
  }, [currentPage, perPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter]);

  // Live follow-ups list & KPIs from backend
  const [followUpsList, setFollowUpsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState(null);
  const [isDeletingPermanent, setIsDeletingPermanent] = useState(false);
  const [dealConvertLead, setDealConvertLead] = useState(null);
  const [showConvertDealModal, setShowConvertDealModal] = useState(false);

  const handleOpenConvertDeal = (item) => {
    setActiveActionMenuId(null);
    const targetLead = item.rawLead || {
      id: item.lead_id || item.id,
      name: item.customer,
      phone: item.phone,
      email: item.email || "",
      city: item.city || "",
      brand_name: item.variant || "",
      model_variant: item.vehicle || "",
    };
    setDealConvertLead(targetLead);
    setShowConvertDealModal(true);
  };

  const [kpis, setKpis] = useState({
    total: 0,
    interested: 0,
    quotation_requested: 0,
    quotation_sent: 0,
    negotiation: 0,
    not_reachable: 0,
    deal_won: 0,
    lost: 0,
    overdue: 0,
    due_today: 0,
    upcoming: 0,
  });
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
  });
  const [leadsList, setLeadsList] = useState([]);
  const [recordingFile, setRecordingFile] = useState(null);

  // New Log form state with current Follow Up Date and Time
  const [callLog, setCallLog] = useState({
    lead_id: null,
    customer: "",
    phone: "",
    vehicle: "",
    outcome: "",
    interaction_date: getTodayDate(),
    interaction_time: getCurrentTimeHHMM(),
    nextDate: "",
    type: "",
    nextTime: "10:00",
    notes: "",
    request_discount: false,
    discount_amount: "",
    proposed_price: "",
    discount_reason: "",
  });

  // Dedicated API: Fetch Live KPI Metrics for Follow-Up Cards
  const fetchFollowUpStats = async (from = startDate, to = endDate) => {
    try {
      const params = {};
      if (from) params.start_date = from;
      if (to) params.end_date = to;
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.get(`${API_URL}/follow-ups/stats`, { params, headers });
      if (res.data && res.data.status && res.data.data) {
        setKpis({
          total: Number(res.data.data.total) || 0,
          interested: Number(res.data.data.interested) || 0,
          quotation_requested: Number(res.data.data.quotation_requested) || 0,
          quotation_sent: Number(res.data.data.quotation_sent) || 0,
          negotiation: Number(res.data.data.negotiation) || 0,
          not_reachable: Number(res.data.data.not_reachable) || 0,
          deal_won: Number(res.data.data.deal_won) || 0,
          lost: Number(res.data.data.lost) || 0,
          overdue: Number(res.data.data.overdue) || 0,
          due_today: Number(res.data.data.due_today) || 0,
          upcoming: Number(res.data.data.upcoming) || 0,
          total: Number(res.data.data.total) || 0,
        });
      }
    } catch (e) {
      console.log("Error fetching follow-up stats:", e);
    }
  };

  // Fetch follow-ups from live backend API following backend contract
  const fetchFollowUps = async (
    page = currentPage,
    limit = perPage,
    search = searchTerm,
    from = startDate,
    to = endDate,
    tab = activeTab,
    viewMode = recordView,
    outcome = outcomeFilter
  ) => {
    try {
      setLoading(true);
      const params = {
        page: page,
        per_page: limit,
      };
      if (viewMode === "trash") {
        params.status = "deleted";
      }
      if (search && search.trim()) {
        params.search = search.trim();
      }
      if (from) {
        params.from_date = from;
        params.start_date = from;
      }
      if (to) {
        params.to_date = to;
        params.end_date = to;
      }
      if (tab && tab !== "all" && viewMode !== "trash") {
        params.tab = tab;
        params.due_filter = tab;
      }
      if (outcome && outcome !== "all") {
        params.outcome = outcome;
      }

      const res = await axios.get(`${API_URL}/follow-ups`, { params });
      if (res.data && res.data.status && Array.isArray(res.data.data)) {
        if (res.data.kpis) {
          setKpis({
            total: Number(res.data.kpis.total) || 0,
            interested: Number(res.data.kpis.interested) || 0,
            quotation_requested: Number(res.data.kpis.quotation_requested) || 0,
            quotation_sent: Number(res.data.kpis.quotation_sent) || 0,
            negotiation: Number(res.data.kpis.negotiation) || 0,
            not_reachable: Number(res.data.kpis.not_reachable) || 0,
            deal_won: Number(res.data.kpis.deal_won) || 0,
            lost: Number(res.data.kpis.lost) || 0,
            overdue: Number(res.data.kpis.overdue) || 0,
            due_today: Number(res.data.kpis.due_today) || 0,
            upcoming: Number(res.data.kpis.upcoming) || 0,
            total: Number(res.data.kpis.total) || 0,
          });
        }
        if (res.data.pagination) {
          setPagination({
            current_page: Number(res.data.pagination.current_page) || page,
            last_page: Number(res.data.pagination.last_page) || 1,
            per_page: Number(res.data.pagination.per_page) || limit,
            total: Number(res.data.pagination.total) || 0,
            from: res.data.pagination.from,
            to: res.data.pagination.to,
          });
        }

        let historyCountByLead = new Map();
        if (viewMode !== "trash") {
          try {
            const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
            const headers = token ? { Authorization: `Bearer ${token}` } : {};
            const historyRes = await axios.get(`${API_URL}/follow-ups`, {
              params: { grouped: "false", per_page: "all" },
              headers,
            });
            const historyList = historyRes.data?.data;
            if (!Array.isArray(historyList)) {
              throw new Error("Follow-up history response is not a list.");
            }

            const historiesByLead = new Map();
            historyList.forEach((followUp) => {
              const leadId = followUp.lead_id || followUp.lead?.id || followUp.lead?.lead_id;
              if (!leadId) return;
              const key = String(leadId);
              if (!historiesByLead.has(key)) historiesByLead.set(key, []);
              historiesByLead.get(key).push(followUp);
            });
            historiesByLead.forEach((history, leadId) => {
              historyCountByLead.set(leadId, countLeadHistoryEntries(history));
            });
          } catch (error) {
            console.error("Error fetching follow-up history counts:", error);
          }
        }

        let rawList = res.data.data;
        if (outcome && outcome !== "all") {
          const lowerOut = outcome.toLowerCase();
          rawList = rawList.filter((item) => {
            const st = (item.status || item.outcome || "").toLowerCase();
            if (lowerOut.includes("deal") || lowerOut.includes("won") || lowerOut.includes("booking")) {
              return st.includes("deal") || st.includes("won") || st.includes("booking") || st.includes("completed");
            }
            if (lowerOut.includes("quotation") || lowerOut.includes("quote")) {
              if (lowerOut.includes("sent") || lowerOut.includes("send")) {
                return st.includes("sent") || st.includes("send");
              }
              return (st.includes("quotation") || st.includes("quote")) && !st.includes("sent") && !st.includes("send");
            }
            if (lowerOut.includes("interested") || lowerOut.includes("call back")) {
              return st.includes("interested") || st.includes("call back");
            }
            if (lowerOut.includes("negotiation") || lowerOut.includes("price")) {
              return st.includes("negotiation") || st.includes("price");
            }
            if (lowerOut.includes("reachable") || lowerOut.includes("busy")) {
              return st.includes("reachable") || st.includes("busy");
            }
            if (lowerOut.includes("lost")) {
              return st.includes("lost");
            }
            if (lowerOut.includes("delivered")) {
              return st.includes("delivered");
            }
            return st === lowerOut;
          });
        }

        const todayStr = new Date().toISOString().split("T")[0];
        const liveItems = rawList.map((item, idx) => {
          const leadId = item.lead_id || item.lead?.id || item.lead?.lead_id || item.id;
          const custName = item.lead?.name || item.customer_name || "Customer";
          const phone = item.lead?.phone || item.phone || "-";
          const city = item.lead?.city || "";
          const vehicle = item.lead?.model_variant || item.vehicle || "-";
          const brand = item.lead?.brand_name || "";
          const outcome = item.status || item.type || "Follow-up Logged";
          let desc = item.notes || "";
          if (desc.includes("automatically sent to")) {
            desc = "Automated CRM Greeting Sent";
          } else if (desc.length > 45) {
            desc = desc.substring(0, 42) + "...";
          }
          const rawDueDate = item.next_follow_up_date || item.follow_up_date || "";
          const dueDate = rawDueDate || "-";
          const dueSub = item.next_follow_up_time ? `Scheduled • ${item.next_follow_up_time}` : (item.follow_up_time ? `Recorded • ${item.follow_up_time}` : "-");
          const rep = item.user_name || item.user?.name || item.lead?.assigned_user_name || "-";
          const rawPriority = String(item.lead?.priority || "").trim();
          const priorityLower = rawPriority.toLowerCase();
          const isHot = priorityLower === "hot";
          const isCold = priorityLower === "cold";
          const isWarm = priorityLower === "warm";
          const avatarNum = ((idx % 4) + 1);

          const rawFollowUpDate = item.follow_up_date || (item.created_at ? item.created_at.slice(0, 10) : "");
          const followUpDateFormatted = rawFollowUpDate
            ? formatDateDDMMYYYY(rawFollowUpDate)
            : "-";
          const nextDueDateFormatted = item.next_follow_up_date
            ? formatDateDDMMYYYY(item.next_follow_up_date)
            : null;

          // Calculate correct tab category
          const isCompleted = (item.status || "").toLowerCase() === "completed";
          const targetDate = item.next_follow_up_date;
          let itemTab = "all";
          if (!isCompleted && targetDate) {
            if (targetDate < todayStr) itemTab = "overdue";
            else if (targetDate === todayStr) itemTab = "today";
            else itemTab = "upcoming";
          } else if (!isCompleted && item.follow_up_date === todayStr) {
            itemTab = "today";
          }

          return {
            id: item.id,
            lead_id: leadId,
            customer: custName,
            phone: phone,
            city: city,
            vehicle: vehicle,
            variant: brand,
            outcome: outcome,
            outcomeDesc: desc,
            badgeClass: (() => {
              const outL = (outcome || "").toLowerCase();
              if (outL.includes("deal") || outL.includes("won") || outL === "completed") return "bg-success text-white fw-bold shadow-xs";
              if (outL.includes("quotation sent") || outL.includes("quotation send")) return "bg-success-subtle text-success border border-success-subtle fw-semibold";
              if (outL.includes("quotation") || outL.includes("quote")) return "bg-info-subtle text-info-emphasis border border-info-subtle fw-semibold";
              if (outL.includes("interested")) return "bg-primary-subtle text-primary border border-primary-subtle fw-semibold";
              if (outL.includes("negotiation") || outL.includes("price")) return "bg-warning-subtle text-warning-emphasis border border-warning-subtle fw-semibold";
              if (outL.includes("reachable") || outL.includes("busy")) return "bg-secondary-subtle text-secondary border border-secondary-subtle fw-semibold";
              if (outL.includes("lost")) return "bg-danger-subtle text-danger border border-danger-subtle fw-semibold";
              return "bg-warning-subtle text-warning border border-warning-subtle";
            })(),
            badgeIcon: (() => {
              const outL = (outcome || "").toLowerCase();
              if (outL.includes("deal") || outL.includes("won") || outL === "completed") return "bi bi-trophy-fill";
              if (outL.includes("quotation sent") || outL.includes("quotation send")) return "bi bi-file-earmark-check-fill";
              if (outL.includes("quotation") || outL.includes("quote")) return "bi bi-file-earmark-spreadsheet-fill";
              if (outL.includes("interested")) return "bi bi-star-fill";
              if (outL.includes("negotiation") || outL.includes("price")) return "bi bi-cash-coin";
              if (outL.includes("reachable") || outL.includes("busy")) return "bi bi-telephone-x";
              if (outL.includes("lost")) return "bi bi-x-circle-fill";
              return "bi bi-telephone-outbound";
            })(),
            is_discount_requested: Boolean(item.is_discount_requested),
            discount_amount: item.discount_amount,
            proposed_price: item.proposed_price,
            rawLead: item.lead,
            rawDueDate: rawDueDate,
            dueTime: dueDate,
            dueSubtext: dueSub,
            rawFollowUpDate: rawFollowUpDate,
            followUpDateFormatted: followUpDateFormatted,
            nextDueDateFormatted: nextDueDateFormatted,
            follow_up_date: item.follow_up_date || "",
            follow_up_time: item.follow_up_time || "",
            next_follow_up_date: item.next_follow_up_date || "",
            next_follow_up_time: item.next_follow_up_time || "",
            created_at: item.created_at || "",
            dateClass: itemTab === "overdue" ? "text-danger" : itemTab === "today" ? "text-warning" : "text-dark",
            rep: rep,
            urgency: isHot ? "Hot" : isCold ? "Cold" : isWarm ? "Warm" : (rawPriority || "Medium"),
            urgencyClass: isHot
              ? "bg-danger-subtle text-danger"
              : isCold
                ? "bg-info-subtle text-info"
                : "bg-warning-subtle text-warning",
            urgencyIcon: isHot ? "bi bi-fire" : isCold ? "bi bi-snow" : null,
            followUpsCount: historyCountByLead.has(String(leadId))
              ? historyCountByLead.get(String(leadId))
              : Number(item.follow_ups_count) || 1,
            avatar: `/image/avatar-${avatarNum}.svg`,
            tab: itemTab,
          };
        });

        setFollowUpsList(liveItems);
      }
    } catch (err) {
      console.log("Follow-ups fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  // Debounced fetch on search and filter change
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchFollowUps(1, perPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [startDate, endDate, searchTerm, activeTab, recordView, outcomeFilter]);

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage);
    fetchFollowUps(newPage, perPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter);
  };

  const handlePerPageChange = (newPerPage) => {
    setPerPage(newPerPage);
    setCurrentPage(1);
    fetchFollowUps(1, newPerPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter);
  };

  //  Submit with explicit Follow Up Date & Follow Up Time
  const handleLogSubmit = async (e) => {
    e.preventDefault();
    if (!callLog.lead_id) {
      showToast("Please select an existing customer lead before saving follow-up.", "warning");
      return;
    }
    if (!callLog.outcome) {
      showToast("Please select Status.", "warning");
      return;
    }
    if (!callLog.notes || !callLog.notes.trim()) {
      showToast("Please enter Call Notes & Conversation Summary.", "warning");
      return;
    }
    const todayDate = getTodayDate();
    const nowTime = getCurrentTimeHHMM();
    const followUpDateVal = callLog.interaction_date || todayDate;
    const followUpTimeVal = toTimeInputValue(callLog.interaction_time, nowTime);

    if (followUpDateVal === todayDate && followUpTimeVal < nowTime) {
      showToast("Follow Up Time cannot be in the past for today's date.", "warning");
      return;
    }

    const minNextFollowUpDate =
      followUpDateVal > todayDate ? followUpDateVal : todayDate;
    if (callLog.nextDate && callLog.nextDate < minNextFollowUpDate) {
      showToast("Next Follow Up Date cannot be earlier than Follow Up Date or today.", "warning");
      return;
    }
    if (callLog.nextDate) {
      const nextTimeVal = toTimeInputValue(callLog.nextTime, nowTime);
      if (callLog.nextDate === todayDate && nextTimeVal < nowTime) {
        showToast("Next Follow Up Time cannot be in the past for today's date.", "warning");
        return;
      }
      if (callLog.nextDate === followUpDateVal && nextTimeVal < followUpTimeVal) {
        showToast("Next Follow Up Time cannot be earlier than Follow Up Time.", "warning");
        return;
      }
    }

    try {
      const now = new Date();
      const res = await axios.post(`${API_URL}/follow-ups`, {
        lead_id: callLog.lead_id,
        customer_name: callLog.customer,
        phone: callLog.phone,
        follow_up_date: callLog.interaction_date || now.toISOString().split("T")[0],
        follow_up_time: callLog.interaction_time || getCurrentTimeHHMM(),
        notes: callLog.notes || "",
        next_follow_up_date: callLog.nextDate || null,
        next_follow_up_time: callLog.nextTime || "10:00",
        status: callLog.outcome,
        lead_status_name: "In Follow-Up",
      });

      if (res?.data && res.data.status === false) {
        showToast(res.data.message || "Failed to record follow-up interaction.", "error");
        return;
      }

      const savedFollowUpId = res?.data?.data?.id || null;
      const canAttachRecording = recordingFile && isRecordingEligibleStatus(callLog.outcome);
      if (canAttachRecording) {
        try {
          const recForm = new FormData();
          recForm.append("file", recordingFile);
          recForm.append("lead_id", String(callLog.lead_id));
          if (savedFollowUpId) recForm.append("follow_up_id", String(savedFollowUpId));
          recForm.append("recording_date", callLog.interaction_date || now.toISOString().split("T")[0]);
          if (callLog.interaction_time) recForm.append("call_time", callLog.interaction_time);
          if (callLog.phone) recForm.append("phone_number", callLog.phone);
          if (callLog.notes) recForm.append("notes", callLog.notes);

          const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
          await axios.post(`${API_URL}/call-recordings`, recForm, {
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              "Content-Type": "multipart/form-data",
            },
          });
        } catch (recErr) {
          console.log("Recording upload error:", recErr);
          showToast(
            extractApiErrorMessage(recErr, "Follow-up saved, but call recording upload failed."),
            "warning"
          );
        }
      }

      showToast(
        canAttachRecording
          ? "Follow-up & call recording saved successfully!"
          : (res?.data?.message || "Follow-up recorded successfully!"),
        "success"
      );
      setRecordingFile(null);
      setShowLogModal(false);
      fetchFollowUps(currentPage, perPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter);
    } catch (err) {
      console.log("Submit error:", err);
      showToast(extractApiErrorMessage(err, `Failed to record follow-up interaction for ${callLog.customer || "lead"}.`), "error");
    }
  };

  // Task 5: Delete single follow-up
  const handleDeleteFollowUp = async (id) => {
    if (!window.confirm("Are you sure you want to delete this follow-up record?")) return;
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.delete(`${API_URL}/follow-ups/${id}`, { headers });
      if (res.data?.status) {
        showToast("Follow-up interaction deleted successfully!", "success");
        fetchFollowUps(currentPage, perPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter);
      } else {
        showToast(res.data?.message || "Failed to delete follow-up.", "error");
      }
    } catch (err) {
      console.log("Delete follow-up error:", err);
      showToast("An error occurred while deleting follow-up.", "error");
    }
  };

  // Task 6: Restore soft-deleted follow-up
  const handleRestoreFollowUp = async (id) => {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.post(`${API_URL}/follow-ups/${id}/restore`, {}, { headers });
      if (res.data?.status) {
        showToast("Follow-up interaction restored successfully!", "success");
        fetchFollowUps(currentPage, perPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter);
      } else {
        showToast(res.data?.message || "Failed to restore follow-up.", "error");
      }
    } catch (err) {
      console.log("Restore follow-up error:", err);
      showToast("An error occurred while restoring follow-up.", "error");
    }
  };

  const handlePermanentDelete = async () => {
    if (!permanentDeleteTarget) return;
    setIsDeletingPermanent(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.delete(`${API_URL}/follow-ups/${permanentDeleteTarget.id}/force`, { headers });
      if (res.data?.status) {
        showToast("Follow-up interaction permanently deleted forever.", "success");
        setPermanentDeleteTarget(null);
        fetchFollowUps(currentPage, perPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter);
      } else {
        showToast(res.data?.message || "Failed to permanently delete follow-up.", "error");
      }
    } catch (err) {
      console.log("Delete follow-up error:", err);
      showToast("An error occurred while permanently deleting follow-up.", "error");
    } finally {
      setIsDeletingPermanent(false);
    }
  };

  // Open & load full customer follow-up interaction history dynamically from backend
  const handleOpenHistory = async (item) => {
    setViewHistoryCustomer({
      ...item,
      allFollowUps: [item],
    });
    setHistoryLoading(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const leadId = item.lead_id;
      let url = `${API_URL}/follow-ups?grouped=false&per_page=all`;
      if (leadId) {
        url += `&lead_id=${leadId}`;
      } else if (item.phone) {
        url += `&search=${encodeURIComponent(item.phone)}`;
      }

      const res = await axios.get(url, { headers });
      const rawData = res.data?.data && Array.isArray(res.data.data) ? res.data.data : [];

      if (rawData.length > 0) {
        const formattedHistory = rawData.map((f, idx) => {
          const rawDate = f.follow_up_date || (f.created_at ? f.created_at.slice(0, 10) : "");
          const formattedDate = rawDate
            ? formatDateDDMMYYYY(rawDate)
            : "-";
          const nextFormatted = f.next_follow_up_date
            ? formatDateDDMMYYYY(f.next_follow_up_date)
            : null;
          return {
            id: f.id,
            type: f.type || "-",
            outcome: f.status || f.type || "Follow-up Logged",
            outcomeDesc: f.notes || "",
            notes: f.notes || "",
            follow_up_date: f.follow_up_date || "",
            follow_up_time: f.follow_up_time || "",
            followUpDateFormatted: formattedDate,
            next_follow_up_date: f.next_follow_up_date || "",
            next_follow_up_time: f.next_follow_up_time || "",
            nextDueDateFormatted: nextFormatted,
            rep: f.user_name || f.user?.name || item.rep || "Representative",
            badgeClass: (f.status || "").toLowerCase() === "completed" ? "bg-success-subtle text-success" : "bg-warning-subtle text-warning",
            badgeIcon: (f.status || "").toLowerCase() === "completed" ? "bi bi-check2-circle" : "bi bi-telephone-outbound",
          };
        });

        setViewHistoryCustomer((prev) => ({
          ...prev,
          allFollowUps: formattedHistory,
        }));
      }
    } catch (err) {
      console.log("Error loading customer follow-up history:", err);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    axios
      .get(`${API_URL}/leads`)
      .then((res) => {
        if (res.data?.data && Array.isArray(res.data.data)) {
          setLeadsList(res.data.data);
        }
      })
      .catch(() => { });
  }, []);

  // Real CSV Export Handler (Exports all records respecting filters directly from backend)
  const handleExportCSV = async () => {
    try {
      showToast("Preparing follow-up export...", "info");
      const exportParams = { per_page: 5000, grouped: "false" };
      if (startDate) {
        exportParams.from_date = startDate;
        exportParams.start_date = startDate;
      }
      if (endDate) {
        exportParams.to_date = endDate;
        exportParams.end_date = endDate;
      }
      if (searchTerm && searchTerm.trim()) {
        exportParams.search = searchTerm.trim();
      }
      if (activeTab && activeTab !== "all") {
        exportParams.tab = activeTab;
      }

      const res = await axios.get(`${API_URL}/follow-ups`, { params: exportParams });
      const rawList = res.data?.status && Array.isArray(res.data?.data) ? res.data.data : [];
      if (rawList.length === 0) {
        showToast("No follow-up records found to export.", "warning");
        return;
      }

      const headers = [
        "ID",
        "Customer Name",
        "Phone",
        "City",
        "Vehicle Interested",
        "Brand",
        "Call Outcome",
        "Notes",
        "Follow-up Date",
        "Follow-up Time",
        "Next Action Date",
        "Next Action Time",
        "Assigned Rep",
      ];

      const csvRows = [
        headers.join(","),
        ...rawList.map((item) => {
          const cust = item.lead?.name || item.customer_name || "";
          const phone = item.lead?.phone || item.phone || "";
          const city = item.lead?.city || "";
          const vehicle = item.lead?.model_variant || item.vehicle || "";
          const brand = item.lead?.brand_name || "";
          const outcome = item.status || item.type || "";
          const notes = (item.notes || "").replace(/"/g, '""');
          const rep = item.user_name || item.user?.name || item.lead?.assigned_user_name || "";
          return [
            item.id || "",
            `"${cust.replace(/"/g, '""')}"`,
            `"${phone}"`,
            `"${city.replace(/"/g, '""')}"`,
            `"${vehicle.replace(/"/g, '""')}"`,
            `"${brand.replace(/"/g, '""')}"`,
            `"${outcome.replace(/"/g, '""')}"`,
            `"${notes}"`,
            `"${item.follow_up_date || ""}"`,
            `"${item.follow_up_time || ""}"`,
            `"${item.next_follow_up_date || ""}"`,
            `"${item.next_follow_up_time || ""}"`,
            `"${rep.replace(/"/g, '""')}"`,
          ].join(",");
        }),
      ].join("\n");

      const blob = new Blob([csvRows], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `follow_ups_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showToast(`Exported ${rawList.length} follow-up records to CSV!`, "success");

      // Log follow-up export in Activity Logs
      logActivity("Follow-up", "export", {
        count: rawList.length,
        format: "CSV",
      });
    } catch (err) {
      console.log("Export error:", err);
      showToast("Failed to export follow-ups to CSV.", "error");
    }
  };

  // Display live items directly from backend server pagination
  const displayedList = followUpsList;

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
              <li className="breadcrumb-item active">Follow-Ups</li>
            </ul>
            <h1 className="page-title mt-1">Follow-Ups & Call Notes Hub</h1>
          </div>

          <div className="page-header-actions d-flex align-items-center gap-2">
            <button
              className={`btn ${recordView === "trash" ? "btn-danger text-white shadow-sm" : "btn-outline-custom"}`}
              onClick={() => {
                const next = recordView === "trash" ? "active" : "trash";
                setRecordView(next);
                setActiveTab("all");
                setCurrentPage(1);
              }}
              title={recordView === "trash" ? "Back to Active Follow-Ups" : "View Deleted Follow-Ups"}
            >
              <i className={`bi ${recordView === "trash" ? "bi-arrow-left" : "bi-trash text-danger"}`}></i>
              <span>{recordView === "trash" ? "Active Follow-Ups" : "Trash"}</span>
            </button>

            {isSuperAdmin && (
              <button
                disabled={isPending("exportCsv")}
                className="btn btn-outline-custom"
                onClick={(e) => run("exportCsv", () => handleExportCSV(e))}
                title="Download follow-up records as CSV"
              >
                {isPending("exportCsv") ? <CustomLoader variant="inline" /> : <i className="bi bi-file-earmark-arrow-down"></i>}
                <span>Export CSV</span>
              </button>
            )}
            {can("followup.log_call") && recordView === "active" && (
              <button
                className="btn btn-primary"
                onClick={() => {
                  setSelectedLead(null);
                  setCallLog({
                    lead_id: null,
                    customer: "",
                    phone: "",
                    vehicle: "",
                    outcome: "",
                    interaction_date: getTodayDate(),
                    interaction_time: getCurrentTimeHHMM(),
                    nextDate: "",
                    type: "",
                    nextTime: "10:00",
                    notes: "",
                    request_discount: false,
                    discount_amount: "",
                    proposed_price: "",
                    discount_reason: "",
                  });
                  setIsCustomerLocked(false);
                  setShowLogModal(true);
                }}
              >
                <i className="bi bi-telephone-plus-fill"></i>
                <span>Log Follow-Up Call</span>
              </button>
            )}
          </div>
        </div>

        {/* Call Outcome Status Counter Cards */}
        <div className="row g-3 mb-4 row-cols-2 row-cols-md-4 row-cols-xl-4">
          {[
            {
              id: "all",
              title: "All Follow-Ups",
              subtitle: "All interaction pipeline",
              count: kpis.total ?? 0,
              icon: "bi bi-check2-all",
              filterVal: "",
              borderColor: "#2563eb",
              textColor: "text-primary",
              bgSubtle: "rgba(37, 99, 235, 0.1)",
            },
            {
              id: "interested",
              title: "Interested / Call Back",
              subtitle: "Positive prospect calls",
              count: kpis.interested ?? 0,
              icon: "bi bi-star-fill",
              filterVal: "Interested / Call Back",
              borderColor: "#0284c7",
              textColor: "text-info",
              bgSubtle: "rgba(2, 132, 199, 0.1)",
            },
            {
              id: "quote_sent",
              title: "Quotation Sent",
              subtitle: "Sent to client",
              count: kpis.quotation_sent ?? 0,
              icon: "bi bi-file-earmark-check-fill",
              filterVal: "Quotation Sent",
              borderColor: "#10b981",
              textColor: "text-success",
              bgSubtle: "rgba(16, 185, 129, 0.1)",
            },
            {
              id: "negotiation",
              title: "Price Negotiation",
              subtitle: "Discussion / Discount pending",
              count: kpis.negotiation ?? 0,
              icon: "bi bi-cash-coin",
              filterVal: "Negotiation / Price Discussion",
              borderColor: "#f59e0b",
              textColor: "text-warning",
              bgSubtle: "rgba(245, 158, 11, 0.1)",
            },
            {
              id: "not_reachable",
              title: "Not Reachable / Busy",
              subtitle: "Callback retries needed",
              count: kpis.not_reachable ?? 0,
              icon: "bi bi-telephone-x-fill",
              filterVal: "Not Reachable / Busy",
              borderColor: "#64748b",
              textColor: "text-secondary",
              bgSubtle: "rgba(100, 116, 139, 0.1)",
            },
            {
              id: "deal_won",
              title: "Booking Done",
              subtitle: "Won bookings",
              count: kpis.deal_won ?? 0,
              icon: "bi bi-trophy-fill",
              filterVal: "Booking Done",
              borderColor: "#16a34a",
              textColor: "text-success",
              bgSubtle: "rgba(22, 163, 74, 0.1)",
            },
            {
              id: "lost",
              title: "Lost to Competitor",
              subtitle: "Closed / Lost leads",
              count: kpis.lost ?? 0,
              icon: "bi bi-x-circle-fill",
              filterVal: "Lost to Competitor / Lost of Lead",
              borderColor: "#ef4444",
              textColor: "text-danger",
              bgSubtle: "rgba(239, 68, 68, 0.1)",
            },
            {
              id: "delivered",
              title: "Delivered",
              subtitle: "Vehicle delivered",
              count: kpis.quotation_requested ?? 0,
              icon: "bi bi-car-front-fill",
              filterVal: "Delivered",
              borderColor: "#0d9488",
              textColor: "text-teal",
              bgSubtle: "rgba(13, 148, 136, 0.1)",
            },
          ].map((c) => {
            const isSelected = outcomeFilter === c.filterVal || (c.filterVal === "" && !outcomeFilter);
            return (
              <div key={c.id} className="col">
                <div
                  className={`card stat-card h-100 ${isSelected ? "shadow-sm border-2" : ""} follow-up-box`}
                  style={{ borderLeft: `4px solid ${c.borderColor}`, borderColor: isSelected ? c.borderColor : undefined }}
                  onClick={() => {
                    setOutcomeFilter(c.filterVal);
                    setCurrentPage(1);
                  }}
                  title={`Filter by ${c.title}`}
                >
                  <div className="stat-card-header d-flex align-items-center justify-content-between mb-2">
                    <span className="stat-card-title fw-bold text-dark text-truncate ui-btn-fs-14">
                      {c.title}
                    </span>
                    <div
                      className="d-flex align-items-center justify-content-center rounded-circle ui-text-size-32"
                      style={{ backgroundColor: c.bgSubtle }}
                    >
                      <i className={`${c.icon} ${c.textColor} follow-up-icon`}></i>
                    </div>
                  </div>
                  <div className="stat-card-value fs-3 fw-bolder text-dark mb-1">{c.count}</div>
                  <span className="small text-muted text-truncate ui-text-fs-12-2">
                    {c.subtitle}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Tab Selector & Filter Card */}
        <div className="card mb-4">
          <div className="card-body py-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
              {/* Tab Pills */}
              <div className="d-flex align-items-center gap-2 flex-wrap">
                {[
                  { id: "all", label: "All Follow-ups", count: kpis.total ?? 0 },
                  { id: "overdue", label: "Overdue", count: kpis.overdue ?? 0 },
                  { id: "today", label: "Due Today", count: kpis.due_today ?? 0 },
                  { id: "upcoming", label: "Upcoming", count: kpis.upcoming ?? 0 },
                ].map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`btn btn-sm px-3 py-1.5 rounded-pill fw-medium ${isActive ? "btn-primary shadow-sm" : "btn-outline-custom"
                        } follow-up-btn ${isActive ? "follow-up-btn-2" : "follow-up-btn-3"}`}
                      onClick={() => {
                        if (activeTab !== tab.id) {
                          setActiveTab(tab.id);
                          setCurrentPage(1);
                        }
                      }}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`badge px-2 py-0.5 rounded-pill ${isActive
                          ? "bg-white text-dark fw-bold"
                          : "bg-light text-secondary border"
                          } ui-text-fs-12`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right Filter Controls: Outcome Filter + Date Range (Start & End) + Search */}
              <div className="d-flex align-items-center gap-2 flex-wrap">
                {/* Call Outcome Filter */}
                <div className="input-group input-group-sm follow-up-box-2">
                  <span className="input-group-text bg-light text-muted px-2" title="Call Outcome">
                    <i className="bi bi-funnel me-1"></i>
                    <span className="ui-text-fs-11-fw-600">Outcome</span>
                  </span>
                  <select
                    className="form-select form-select-sm"
                    value={outcomeFilter}
                    onChange={(e) => setOutcomeFilter(e.target.value)}
                  >
                    <option value="">All Statuses</option>
                    {FOLLOW_UP_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                {/* Start Date */}
                <div className="input-group input-group-sm ui-box-minw-185">
                  <span className="input-group-text bg-light text-muted px-2" title="Start Date">
                    <i className="bi bi-calendar-event me-1"></i>
                    <span className="ui-text-fs-11-fw-600">From</span>
                  </span>
                  <DateInput
                    
                    className="form-control form-control-sm"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    title="Filter from start date"
                  />
                </div>

                {/* End Date */}
                <div className="input-group input-group-sm ui-box-minw-175">
                  <span className="input-group-text bg-light text-muted px-2" title="End Date">
                    <i className="bi bi-calendar-check me-1"></i>
                    <span className="ui-text-fs-11-fw-600">To</span>
                  </span>
                  <DateInput
                    
                    className="form-control form-control-sm"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    title="Filter to end date"
                  />
                </div>

                {/* Clear Filter Button */}
                {(startDate || endDate || outcomeFilter || searchTerm) && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary px-2 d-flex align-items-center gap-1 ui-btn-h-31-fs-13"
                    onClick={() => {
                      setStartDate("");
                      setEndDate("");
                      setOutcomeFilter("");
                      setSearchTerm("");
                    }}
                    title="Clear All Filters"
                  >
                    <i className="bi bi-x-circle"></i>
                    <span>Reset</span>
                  </button>
                )}

                {/* Search Box */}
                <div className="input-group input-group-sm follow-up-box-3">
                  <span className="input-group-text">
                    <i className="bi bi-search"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Search follow-ups..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={() => setSearchTerm("")}
                      title="Clear Search"
                    >
                      <i className="bi bi-x"></i>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Follow-Ups List Table */}
        <div className="card">
          <div className="card-header d-flex justify-content-between align-items-center">
            <h5 className="card-title mb-0">Follow-Up Schedule & Call Tracker</h5>
            <span className="text-muted small">Real-time interaction queue</span>
          </div>

          <div className="table-responsive ui-box">
            <table className="table table-custom align-middle mb-0">
              <thead>
                <tr>
                  <th className="text-center ui-head-cell-w-50">No</th>
                  <th className="text-center ui-head-cell-w-65">Action</th>
                  <th>Customer & Contact</th>
                  <th>Vehicle Interested</th>
                  <th>Last Call Outcome</th>
                  <th>Follow-up Date</th>
                  <th>Assigned Rep & Urgency</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="7" className="text-center py-5">
                      <CustomLoader variant="inline" className="text-primary me-2" />
                      <span className="text-muted small">Loading follow-ups...</span>
                    </td>
                  </tr>
                ) : displayedList.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="text-center py-5 text-muted">
                      <i className="bi bi-inbox fs-3 d-block mb-2 text-secondary"></i>
                      No follow-up records found for this filter.
                    </td>
                  </tr>
                ) : (
                  displayedList.map((item, index) => (
                    <tr key={item.id}>
                      <td className="text-center">
                        <span className="text-muted small fw-semibold">
                          {(currentPage - 1) * perPage + index + 1}
                        </span>
                      </td>
                      {/* 1. Action Column with 3-Dots Dropdown Menu or Restore Button */}
                      <td className="text-center" onClick={(e) => e.stopPropagation()}>
                        {recordView === "trash" ? (
                          <div className="d-flex align-items-center justify-content-center gap-1">
                            <button
                              disabled={isPending(`restoreFollowUp-${item.id}`)}
                              type="button"
                              className="btn btn-sm btn-outline-success d-inline-flex align-items-center gap-1 px-2.5 py-1 fw-bold rounded-pill shadow-xs"
                              onClick={() => run(`restoreFollowUp-${item.id}`, () => handleRestoreFollowUp(item.id))}
                              title="Restore this deleted follow-up"
                            >
                              {isPending(`restoreFollowUp-${item.id}`) ? <CustomLoader variant="inline" /> : <i className="bi bi-arrow-counterclockwise"></i>}
                              <span>Restore</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1 px-2.5 py-1 fw-bold rounded-pill shadow-xs"
                              onClick={() => setPermanentDeleteTarget(item)}
                              title="Permanently delete this follow-up forever"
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
                              title="Quick Actions"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveActionMenuId(activeActionMenuId === item.id ? null : item.id);
                              }}
                            >
                              <i className="bi bi-three-dots-vertical fs-6 text-dark"></i>
                            </button>

                            {activeActionMenuId === item.id && (
                              <div
                                className="dropdown-menu show shadow-lg border rounded-3 p-1 position-absolute start-0 text-start ui-box-minw-210-bg"
                                style={{ top: index >= Math.max(1, displayedList.length - 4) ? "auto" : "100%", bottom: index >= Math.max(1, displayedList.length - 4) ? "calc(100% + 4px)" : "auto" }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {/* View Follow-Up History */}
                                <button
                                  type="button"
                                  className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-dark"
                                  onClick={() => {
                                    setActiveActionMenuId(null);
                                    handleOpenHistory(item);
                                  }}
                                >
                                  <i className="bi bi-clock-history text-info"></i>
                                  <span>View History ({item.followUpsCount || 1})</span>
                                </button>

                                {/* Call Now / Log Call - Hide if Booking Done */}
                                {can("followup.call_now") && !isLeadBookingDone(item) && (
                                  <button
                                    type="button"
                                    className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 rounded-2 fw-semibold text-primary follow-up-btn-4"
                                    onClick={() => {
                                      setActiveActionMenuId(null);
                                      setSelectedLead(item.customer);
                                      const existingDisc = item.lead_id ? discountApprovalApi.getLeadApprovalStatus(item.lead_id) : null;
                                      setCallLog({
                                        lead_id: item.lead_id || item.id,
                                        customer: item.customer,
                                        phone: item.phone,
                                        vehicle: item.vehicle,
                                        outcome: "",
                                        interaction_date: getTodayDate(),
                                        interaction_time: getCurrentTimeHHMM(),
                                        nextDate: item.dueTime && /^\d{4}-\d{2}-\d{2}$/.test(item.dueTime) ? item.dueTime : "",
                                        type: "",
                                        nextTime: toTimeInputValue(item.next_follow_up_time, "10:00"),
                                        notes: "",
                                        request_discount: (item.outcome || "").toLowerCase().includes("negotiation") && existingDisc && existingDisc.status === "pending" ? true : false,
                                        discount_amount: existingDisc ? String(existingDisc.discount_amount || "") : "",
                                        proposed_price: existingDisc ? String(existingDisc.proposed_price || "") : "",
                                        discount_reason: existingDisc ? existingDisc.reason || "" : "",
                                      });
                                      setIsCustomerLocked(true);
                                      setShowLogModal(true);
                                    }}
                                  >
                                    <i className="bi bi-telephone-fill text-primary"></i>
                                    <span>Call Now / Log</span>
                                  </button>
                                )}

                                {/* Send Quotation */}
                                {can("followup.send_quotation") && (
                                  <Link
                                    href={item.lead_id ? `/admin/quotation/create?lead_id=${item.lead_id}` : `/admin/quotation`}
                                    className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-dark text-decoration-none"
                                    onClick={() => setActiveActionMenuId(null)}
                                  >
                                    <i className="bi bi-file-earmark-spreadsheet text-success"></i>
                                    <span>Send Quotation</span>
                                  </Link>
                                )}

                                {/* View Lead 360 Profile */}
                                {(item.lead_id || item.id) && (
                                  <Link
                                    href={getLeadProfileHref(item.lead_id || item.id)}
                                    className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-dark text-decoration-none"
                                    onClick={() => setActiveActionMenuId(null)}
                                  >
                                    <i className="bi bi-person-lines-fill text-info"></i>
                                    <span>View Lead Profile</span>
                                  </Link>
                                )}

                                {/* Convert Booking */}
                                {!String(
                                  item.outcome ||
                                  item.status ||
                                  item.lead_status ||
                                  item.status_name ||
                                  item.lead?.status_name ||
                                  item.lead?.status?.name ||
                                  ""
                                )
                                  .toLowerCase()
                                  .includes("booking") && (
                                    <button
                                      type="button"
                                      className="dropdown-item d-flex align-items-center gap-2 py-2 px-3 small text-success fw-semibold"
                                      onClick={() => handleOpenConvertDeal(item)}
                                    >
                                      <i className="bi bi-trophy-fill text-success"></i>
                                      <span>Convert Booking</span>
                                    </button>
                                  )}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* 2. Customer & Contact */}
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <img className="follow-up-img"
                            src={item.avatar}
                            alt={item.customer}
                          />
                          <div>
                            <div className="d-flex align-items-center gap-1">
                              {item.lead_id || item.id ? (
                                <Link
                                  href={getLeadProfileHref(item.lead_id || item.id)}
                                  className="customer-name-link fw-semibold small text-decoration-none d-inline-flex align-items-center gap-1 hover-underline"
                                  title="View Inquiry Details"
                                >
                                  <span>{item.customer}</span>
                                  <i className="bi bi-box-arrow-up-right ui-text-fs-11-3"></i>
                                </Link>
                              ) : (
                                <span className="text-dark fw-bold small">{item.customer}</span>
                              )}
                              {item.followUpsCount > 0 && (
                                <span
                                  className="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill ms-1 ui-text-fs-10-2"
                                >
                                  <i className="bi bi-clock-history me-1"></i>{item.followUpsCount} Calls
                                </span>
                              )}
                            </div>
                            <div className="text-muted ui-box-fs-12">
                              {item.phone}{item.city ? ` • ${item.city}` : ""}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 3. Vehicle Interested */}
                      <td>
                        <span className="text-dark fw-semibold small">{item.vehicle}</span>
                        {item.variant ? (
                          <div className="text-muted ui-box-fs-12">
                            {item.variant}
                          </div>
                        ) : null}
                      </td>

                      {/* 4. Last Call Outcome */}
                      <td>
                        <span className={`badge ${item.badgeClass} small`}>
                          <i className={`${item.badgeIcon || "bi bi-telephone-outbound"} me-1`}></i>
                          {item.outcome}
                        </span>
                        {/* Discount Status Badge */}
                        {(() => {
                          const discInfo = getFollowUpDiscountInfo(item);
                          if (!discInfo) return null;
                          if (discInfo.status === "pending") {
                            return (
                              <div className="mt-1">
                                <span
                                  className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle fw-bold follow-up-text"
                                  title={`Discount ₹${discInfo.amount.toLocaleString("en-IN")} pending approval`}
                                >
                                  <i className="bi bi-hourglass-split me-1 text-warning"></i>
                                  Disc: ₹{discInfo.amount.toLocaleString("en-IN")} (Pending)
                                </span>
                              </div>
                            );
                          }
                          if (discInfo.status === "approved") {
                            return (
                              <div className="mt-1">
                                <span
                                  className="badge bg-success text-white fw-bold follow-up-text"
                                  title={`Discount ₹${discInfo.amount.toLocaleString("en-IN")} Approved`}
                                >
                                  <i className="bi bi-patch-check-fill me-1"></i>
                                  Disc: ₹{discInfo.amount.toLocaleString("en-IN")} (Approved)
                                </span>
                              </div>
                            );
                          }
                          if (discInfo.status === "rejected") {
                            return (
                              <div className="mt-1">
                                <span
                                  className="badge bg-danger-subtle text-danger border border-danger-subtle fw-semibold follow-up-text"
                                  title="Discount request was rejected"
                                >
                                  <i className="bi bi-x-circle-fill me-1"></i>
                                  Disc. Rejected
                                </span>
                              </div>
                            );
                          }
                          return null;
                        })()}
                        <div className="text-muted small mt-1 text-truncate follow-up-box-4" title={item.outcomeDesc}>
                          {item.outcomeDesc}
                        </div>
                      </td>

                      {/* 5. Follow-up / Created Date and Scheduled Next Due */}
                      <td>
                        <div className="text-dark fw-bold small d-flex align-items-center gap-1 flex-wrap">
                          <i className="bi bi-calendar-check text-primary"></i>
                          <span>{item.followUpDateFormatted}</span>
                          {item.follow_up_time && (
                            <span className="text-muted fw-normal ms-1 ui-box-fs-12">
                              • {item.follow_up_time}
                            </span>
                          )}
                        </div>

                        {/* Task 5 Dynamic Quick Triggers based on outcome */}
                        {(() => {
                          const outcomeLower = (item.outcome || "").toLowerCase();
                          const isQuotationReq = (outcomeLower.includes("quotation") || outcomeLower.includes("quote")) &&
                            !outcomeLower.includes("sent") && !outcomeLower.includes("send");
                          const isQuotationSent = outcomeLower.includes("quotation sent") || outcomeLower.includes("quotation send");

                          if (isQuotationReq) {
                            return (
                              <div className="mt-1">
                                <Link
                                  href={item.lead_id ? `/admin/quotation/create?lead_id=${item.lead_id}` : `/admin/quotation`}
                                  className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1 py-0 px-2 rounded-pill shadow-xs ui-text-fs-11-fw-600"
                                  title="Send quotation for this customer"
                                >
                                  <i className="bi bi-file-earmark-plus"></i>
                                  <span>Quotation Send</span>
                                </Link>
                              </div>
                            );
                          }
                          const isAlreadyBooked = String(
                            item.outcome ||
                            item.status ||
                            item.lead_status ||
                            item.status_name ||
                            item.lead?.status_name ||
                            item.lead?.status?.name ||
                            ""
                          )
                            .toLowerCase()
                            .includes("booking");
                          if (isQuotationSent && !isAlreadyBooked) {
                            return (
                              <div className="mt-1">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-success d-inline-flex align-items-center gap-1 py-0 px-2 rounded-pill shadow-xs ui-text-fs-11-fw-600"
                                  onClick={() => handleOpenConvertDeal(item)}
                                  title="Convert to Deal"
                                >
                                  <i className="bi bi-trophy"></i>
                                  <span>Booking Done</span>
                                </button>
                              </div>
                            );
                          }
                          return null;
                        })()}

                        {item.nextDueDateFormatted && (
                          <div className="text-warning-emphasis small mt-1 ui-text-fs-12">
                            <i className="bi bi-alarm-fill text-warning me-1"></i>
                            Next: <strong>{item.nextDueDateFormatted}</strong> {item.next_follow_up_time || ""}
                          </div>
                        )}
                      </td>

                      {/* 6. Assigned Rep & Urgency (Combined to eliminate horizontal scrolling) */}
                      <td>
                        <div className="d-flex flex-column align-items-start gap-1">
                          <span className="text-dark fw-semibold small">{item.rep}</span>
                          <span className={`badge ${item.urgencyClass} px-2 py-1 rounded-pill small ui-text-fs-11`}>
                            {item.urgencyIcon && <i className={`${item.urgencyIcon} me-1`}></i>}
                            {item.urgency}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls following backend contract */}
          {!loading && (pagination.total > 0 || displayedList.length > 0) && (
            <Pagination
              currentPage={pagination.current_page || currentPage}
              lastPage={pagination.last_page || 1}
              total={pagination.total || displayedList.length}
              perPage={pagination.per_page || perPage}
              onPageChange={handlePageChange}
              onPerPageChange={handlePerPageChange}
              perPageOptions={[10, 20, 50, 100]}
              itemName="follow-ups"
            />
          )}
        </div>

        {/* Log Call Modal */}
        {showLogModal && (
          <div className="modal-backdrop-custom">
            <div className="modal-dialog-custom modal-lg" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header-custom">
                <h5 className="modal-title-custom text-white mb-0 fs-5 fw-bold ui-label-color">
                  <i className="bi bi-telephone-outbound-fill text-primary"></i> Log Call Interaction
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowLogModal(false)}
                ></button>
              </div>

              <form onSubmit={(e) => { e.preventDefault(); run("logFollowUp", () => handleLogSubmit(e)); }}>
                <div className="modal-body-custom">
                  <div className="row g-3">
                    <div className="col-12">
                      <div className="d-flex align-items-center justify-content-between mb-1">
                        <label className="form-label text-dark fw-semibold small mb-0">
                          Choose Existing Customer Inquiry (Optional)
                        </label>
                        {isCustomerLocked && (
                          <span className="badge bg-secondary-subtle text-dark border small ui-text-fs-11">
                            <i className="bi bi-lock-fill text-primary me-1"></i>
                            Locked to Current Customer Lead
                          </span>
                        )}
                      </div>
                      <select
                        className="form-select"
                        value={callLog.lead_id || ""}
                        disabled={isCustomerLocked}
                        onChange={(e) => {
                          const lid = e.target.value;
                          const selected = leadsList.find((l) => String(l.id) === String(lid));
                          if (selected) {
                            setCallLog({
                              ...callLog,
                              lead_id: selected.id,
                              customer: selected.name,
                              phone: selected.phone,
                              vehicle: selected.model_variant || "",
                            });
                          } else {
                            setCallLog({ ...callLog, lead_id: null, customer: "", phone: "", vehicle: "" });
                          }
                        }}
                      >
                        <option value="">-- Choose Existing Inquiry to Auto-fill --</option>
                        {callLog.lead_id && !leadsList.some((l) => String(l.id) === String(callLog.lead_id)) && (
                          <option value={callLog.lead_id}>
                            {callLog.customer || "Customer"} ({callLog.phone || "-"}) - {callLog.vehicle || "General Inquiry"}
                          </option>
                        )}
                        {leadsList.filter((l) => !isLeadBookingDone(l)).map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name} ({l.phone}) - {l.model_variant || "General Inquiry"}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        Customer Name <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control bg-light"
                        value={callLog.customer}
                        readOnly
                        disabled
                        tabIndex={-1}
                        style={{ pointerEvents: "none" }}
                        placeholder="Select an inquiry above"
                        required
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        Phone Number <span className="text-danger">*</span>
                      </label>
                      <input
                        type="tel"
                        className="form-control bg-light"
                        value={callLog.phone}
                        readOnly
                        disabled
                        tabIndex={-1}
                        style={{ pointerEvents: "none" }}
                        placeholder="Auto-filled from inquiry"
                        required
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        Status <span className="text-danger">*</span>
                      </label>
                      <select
                        className="form-select"
                        value={callLog.outcome}
                        onChange={(e) => {
                          const val = e.target.value;
                          const isNeg = val.toLowerCase().includes("negotiation");
                          if (!isRecordingEligibleStatus(val)) {
                            setRecordingFile(null);
                          }
                          setCallLog({
                            ...callLog,
                            outcome: val,
                            request_discount: isNeg ? callLog.request_discount : false,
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
                        Follow Up Date <span className="text-danger">*</span>
                      </label>
                      <DateInput
                        className="form-control"
                        min={getTodayDate()}
                        value={callLog.interaction_date}
                        onChange={(e) => {
                          const val = e.target.value;
                          const today = getTodayDate();
                          const nowTime = getCurrentTimeHHMM();
                          const nextInteractionDate = val && val < today ? today : val;
                          let nextInteractionTime = callLog.interaction_time;
                          if (nextInteractionDate === today && nextInteractionTime && toTimeInputValue(nextInteractionTime, nowTime) < nowTime) {
                            nextInteractionTime = nowTime;
                          }
                          setCallLog({ ...callLog, interaction_date: nextInteractionDate, interaction_time: nextInteractionTime });
                        }}
                        required
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">
                        Follow Up Time <span className="text-danger">*</span>
                      </label>
                      <input
                        type="time"
                        className="form-control"
                        min={callLog.interaction_date === getTodayDate() ? getCurrentTimeHHMM() : undefined}
                        onClick={(e) => {
                          try {
                            e.target.showPicker?.();
                          } catch (err) { }
                        }}
                        value={toTimeInputValue(callLog.interaction_time, getCurrentTimeHHMM())}
                        onChange={(e) => {
                          const val = e.target.value;
                          const nowTime = getCurrentTimeHHMM();
                          if (callLog.interaction_date === getTodayDate() && val && val < nowTime) {
                            showToast("Follow Up Time cannot be earlier than current time.", "warning");
                            setCallLog({ ...callLog, interaction_time: nowTime });
                            return;
                          }
                          setCallLog({ ...callLog, interaction_time: val });
                        }}
                        required
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">Next Follow Up Date</label>
                      <DateInput
                        className="form-control"
                        min={callLog.interaction_date && callLog.interaction_date > getTodayDate() ? callLog.interaction_date : getTodayDate()}
                        onClick={(e) => {
                          try {
                            e.target.showPicker?.();
                          } catch (err) { }
                        }}
                        value={callLog.nextDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          const today = getTodayDate();
                          const nowTime = getCurrentTimeHHMM();
                          const minDate = callLog.interaction_date && callLog.interaction_date > today ? callLog.interaction_date : today;
                          const resolvedDate = val && val < minDate ? minDate : val;
                          let resolvedNextTime = callLog.nextTime;
                          const currentNextTime = toTimeInputValue(resolvedNextTime, "10:00");
                          if (resolvedDate === today && currentNextTime < nowTime) {
                            resolvedNextTime = nowTime;
                          }
                          const interactionTimeVal = toTimeInputValue(callLog.interaction_time, nowTime);
                          if (resolvedDate && resolvedDate === callLog.interaction_date && toTimeInputValue(resolvedNextTime, nowTime) < interactionTimeVal) {
                            resolvedNextTime = interactionTimeVal;
                          }
                          setCallLog({ ...callLog, nextDate: resolvedDate, nextTime: resolvedNextTime });
                        }}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label text-dark fw-semibold small">Next Follow Up Time</label>
                      <input
                        type="time"
                        className="form-control"
                        min={(() => {
                          const today = getTodayDate();
                          const nowTime = getCurrentTimeHHMM();
                          let minT = callLog.nextDate === today ? nowTime : "";
                          if (callLog.nextDate && callLog.nextDate === callLog.interaction_date) {
                            const intTime = toTimeInputValue(callLog.interaction_time, nowTime);
                            if (!minT || intTime > minT) minT = intTime;
                          }
                          return minT || undefined;
                        })()}
                        onClick={(e) => {
                          try {
                            e.target.showPicker?.();
                          } catch (err) { }
                        }}
                        value={toTimeInputValue(callLog.nextTime, callLog.nextDate === getTodayDate() ? getCurrentTimeHHMM() : "10:00")}
                        onChange={(e) => {
                          const val = e.target.value;
                          const today = getTodayDate();
                          const nowTime = getCurrentTimeHHMM();
                          let minT = callLog.nextDate === today ? nowTime : "";
                          if (callLog.nextDate && callLog.nextDate === callLog.interaction_date) {
                            const intTime = toTimeInputValue(callLog.interaction_time, nowTime);
                            if (!minT || intTime > minT) minT = intTime;
                          }
                          if (minT && val && val < minT) {
                            showToast("Next Follow Up Time cannot be earlier than current time.", "warning");
                            setCallLog({ ...callLog, nextTime: minT });
                            return;
                          }
                          setCallLog({ ...callLog, nextTime: val });
                        }}
                      />
                    </div>

                    {isRecordingEligibleStatus(callLog.outcome) && (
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
                            onChange={(e) => setRecordingFile(e.target.files?.[0] || null)}
                          />
                          {recordingFile && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger flex-shrink-0"
                              onClick={() => setRecordingFile(null)}
                              title="Remove selected audio"
                            >
                              <i className="bi bi-x-lg"></i>
                            </button>
                          )}
                        </div>
                        {recordingFile && (
                          <div className="form-text text-success small">
                            <i className="bi bi-file-earmark-music me-1"></i>
                            Selected: {recordingFile.name} ({(recordingFile.size / 1024 / 1024).toFixed(2)} MB)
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
                        value={callLog.notes}
                        onChange={(e) => setCallLog({ ...callLog, notes: e.target.value })}
                        required
                      ></textarea>
                    </div>
                  </div>
                </div>

                <div className="modal-footer-custom">
                  <button type="button" className="btn btn-outline-custom" onClick={() => setShowLogModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={isPending("logFollowUp")}>
                    {isPending("logFollowUp") ? <CustomLoader variant="inline" className="me-1" /> : <i className="bi bi-check-circle me-1"></i>} Save Interaction
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Task 4: Customer Follow-Up History Modal */}
        {viewHistoryCustomer && (
          <div className="modal-backdrop-custom">
            <div className="modal-dialog-custom modal-lg" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header-custom d-flex justify-content-between align-items-center">
                <div>
                  <h5 className="modal-title-custom text-white mb-0 fs-5 fw-bold">
                    <i className="bi bi-clock-history text-info me-2"></i>
                    Follow-Up History: {viewHistoryCustomer.customer}
                  </h5>
                  <div className="text-white-50 small mt-1">
                    {viewHistoryCustomer.phone} {viewHistoryCustomer.vehicle ? ` • ${viewHistoryCustomer.vehicle}` : ""}
                    <span className="badge bg-light text-dark ms-2">{viewHistoryCustomer.allFollowUps?.length || 1} Interactions Logged</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setViewHistoryCustomer(null)}
                ></button>
              </div>

              <div className="modal-body-custom p-3 follow-up-box-5">
                {historyLoading ? (
                  <div className="text-center py-5">
                    <CustomLoader variant="inline" className="text-primary me-2" />
                    <span className="text-muted small">Loading complete interaction history...</span>
                  </div>
                ) : (
                  <div className="timeline-custom">
                    {(viewHistoryCustomer.allFollowUps || []).map((follow, idx) => (
                      <div key={follow.id || idx} className="card mb-3 border shadow-xs rounded-3">
                        <div className="card-body p-3">
                          <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap mb-2">
                            <div className="d-flex align-items-center gap-2">
                              <span className="badge bg-primary text-white rounded-pill px-2 py-1 ui-text-fs-11">
                                #{(viewHistoryCustomer.allFollowUps?.length || 1) - idx}
                              </span>
                              <span className={`badge ${follow.badgeClass || "bg-info-subtle text-info"} px-2.5 py-1 rounded-pill small fw-bold`}>
                                <i className={`${follow.badgeIcon || "bi bi-telephone-outbound"} me-1`}></i>
                                {follow.outcome}
                              </span>
                              <span className="badge bg-light text-secondary border px-2 py-1 small">
                                {follow.type || "-"}
                              </span>
                            </div>
                            <div className="text-muted small d-flex align-items-center gap-2">
                              <span>
                                <i className="bi bi-calendar-check me-1 text-primary"></i>
                                <strong>{follow.followUpDateFormatted || follow.follow_up_date || "-"}</strong>
                              </span>
                              {follow.follow_up_time && (
                                <span>
                                  <i className="bi bi-clock me-1 text-secondary"></i>
                                  {follow.follow_up_time}
                                </span>
                              )}
                              {recordView === "active" && (
                                <button
                                  disabled={isPending(`deleteFollowUp-${follow.id}`)}
                                  type="button"
                                  className="btn btn-sm btn-outline-danger p-0 px-1 border-0"
                                  title="Delete this interaction"
                                  onClick={async () => {
                                    await run(`deleteFollowUp-${follow.id}`, () => handleDeleteFollowUp(follow.id));
                                    setViewHistoryCustomer(null);
                                  }}
                                >
                                  {isPending(`deleteFollowUp-${follow.id}`) ? <CustomLoader variant="inline" /> : <i className="bi bi-trash3"></i>}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="p-2.5 rounded bg-light border-start border-3 border-primary mb-2 text-dark small ui-box-5">
                            {follow.outcomeDesc || follow.notes || "No call notes recorded for this interaction."}
                          </div>

                          <div className="d-flex justify-content-between align-items-center gap-2 flex-wrap small text-muted pt-1">
                            <div>
                              {follow.nextDueDateFormatted || follow.next_follow_up_date ? (
                                <span className="text-warning-emphasis fw-semibold">
                                  <i className="bi bi-alarm-fill text-warning me-1"></i>
                                  Next Follow-Up: <strong>{follow.nextDueDateFormatted || follow.next_follow_up_date}</strong> {follow.next_follow_up_time || ""}
                                </span>
                              ) : (
                                <span>No next follow-up scheduled</span>
                              )}
                            </div>
                            <div className="text-dark fw-semibold">
                              <i className="bi bi-person-check me-1 text-primary"></i>
                              {follow.rep || "Representative"}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="modal-footer-custom d-flex justify-content-between">
                <div>
                  {viewHistoryCustomer.lead_id && (
                    <Link
                      href={getLeadProfileHref(viewHistoryCustomer.lead_id)}
                      className="btn btn-sm btn-outline-primary"
                    >
                      <i className="bi bi-person-lines-fill me-1"></i> View Full Lead Profile
                    </Link>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary px-4"
                  onClick={() => setViewHistoryCustomer(null)}
                >
                  Close
                </button>
              </div>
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
                    Are you sure you want to permanently delete this follow-up record for <strong>&quot;{permanentDeleteTarget.customer || "this customer"}&quot;</strong>? This record will be deleted forever and <strong>cannot be restored</strong>.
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

        {/* Convert to Deal Modal (Task 4 & 5) */}
        {showConvertDealModal && dealConvertLead && (
          <ConvertDealModal
            isOpen={showConvertDealModal}
            lead={dealConvertLead}
            onClose={() => {
              setShowConvertDealModal(false);
              setDealConvertLead(null);
            }}
            onSuccess={() => {
              fetchFollowUps(currentPage, perPage, searchTerm, startDate, endDate, activeTab, recordView, outcomeFilter);
            }}
            showToast={showToast}
          />
        )}
      </div>
    </AdminLayout>
  );
}
