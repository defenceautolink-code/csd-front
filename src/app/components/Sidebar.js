"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useToast } from "./Toast";
import { canAccessAdminPath, getRoleDashboardPath, clearAuthSession, formatRoleDisplayName, normalizeRole } from "@/utils/auth";
import CustomLoader from "@/components/common/CustomLoader";
import useAsyncAction from "@/utils/useAsyncAction";

export default function Sidebar({ isOpen, isCollapsed, onCloseMobile }) {
  const { run, isPending } = useAsyncAction();
  const pathname = usePathname();
  const { showToast } = useToast();
  const [currentUser, setCurrentUser] = useState(null);
  const navRef = React.useRef(null);

  // Restore sidebar scroll position on mount and route change
  useEffect(() => {
    if (typeof window !== "undefined" && navRef.current) {
      const savedScroll = sessionStorage.getItem("carcrm_sidebar_scroll");
      if (savedScroll !== null) {
        navRef.current.scrollTop = Number(savedScroll);
      }
    }
  }, [pathname]);

  const handleNavScroll = (e) => {
    if (typeof window !== "undefined") {
      sessionStorage.setItem("carcrm_sidebar_scroll", e.currentTarget.scrollTop);
    }
  };

  useEffect(() => {
    const syncUser = () => {
      if (typeof window !== "undefined") {
        const userStr = localStorage.getItem("user");
        if (userStr) {
          try {
            setCurrentUser(JSON.parse(userStr));
          } catch (e) {
            console.error(e);
          }
        }
      }
    };

    syncUser();
    window.addEventListener("csd_user_updated", syncUser);
    return () => window.removeEventListener("csd_user_updated", syncUser);
  }, []);

  const isLinkActive = (path) => {
    if (
      path === "/admin/dashboard" &&
      (pathname === "/" ||
        pathname === "/admin" ||
        pathname === "/admin/dashboard" ||
        pathname === "/dashboard")
    ) {
      return true;
    }
    return pathname === path || pathname?.startsWith(`${path}/`);
  };

  const userRole = typeof currentUser?.role === "object"
    ? (currentUser.role.title || currentUser.role.name || "Super Admin")
    : (currentUser?.role || "Super Admin");
  const roleNorm = normalizeRole(userRole);
  const displayRoleName = formatRoleDisplayName(userRole);
  const canNavigate = (path) => canAccessAdminPath(path, currentUser);

  const handleLogout = async () => {
    try {
      const token = localStorage.getItem("token") || localStorage.getItem("auth_token");
      const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";
      if (token) {
        fetch(`${API_URL}/auth/logout`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
        }).catch(() => { });
      }
    } catch (_) { }
    clearAuthSession();
    showToast("Signed out successfully", "info");
    router.push("/login");
  };

  const getRoleBadgeGradient = () => {
    switch (roleNorm) {
      case "sales_manager":
        return "linear-gradient(135deg, #EE6800, #C25400)";
      case "sales_executive":
        return "linear-gradient(135deg, #58632A, #3F4912)";
      case "receptionist":
      case "backoffice":
        return "linear-gradient(135deg, #6B7735, #58632A)";
      case "accountant":
        return "linear-gradient(135deg, #000080, #131C27)";
      case "super_admin":
      default:
        return "linear-gradient(135deg, #58632A, #000080)";
    }
  };

  return (
    <aside className={`app-sidebar ${isOpen ? "show" : ""}`} id="appSidebar">
      {/* Brand Logo */}
      <div className="sidebar-brand">
        <Link
          href={getRoleDashboardPath(userRole)}
          className="d-flex align-items-center gap-2 text-decoration-none overflow-hidden"
          onClick={onCloseMobile}
        >
          <div className="brand-logo-badge">
            <img src="/image/logo.png" alt="Defence Autolink Logo" />
          </div>
          <div className="brand-text d-flex flex-column ui-box-9">
            <span className="brand-title text-truncate">Defence Autolink</span>
            <span className="brand-subtitle text-truncate">
              {displayRoleName} Workspace
            </span>
          </div>
        </Link>
      </div>

      {/* Navigation Links */}
      <div className="sidebar-nav-container" ref={navRef} onScroll={handleNavScroll}>
        {/* ===================================================================
            1. SALES EXECUTIVE MENU
            =================================================================== */}
        {userRole === "Sales Executive" && (
          <>
            <div className="nav-section-title">Conversion Desk</div>
            <ul className="sidebar-nav">
              {canNavigate("/sales-executive/dashboard") && <li className="nav-item">
                <Link
                  href="/sales-executive/dashboard"
                  className={`nav-link ${isLinkActive("/sales-executive/dashboard") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-grid-1x2-fill"></i>
                  <span>Sales Dashboard</span>
                </Link>
              </li>}
              {canNavigate("/sales-executive/leads") && <li className="nav-item">
                <Link
                  href="/sales-executive/leads"
                  className={`nav-link ${isLinkActive("/sales-executive/leads") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-funnel-fill"></i>
                  <span>My Assigned Inquiries</span>
                </Link>
              </li>}
              {canNavigate("/sales-executive/pipeline") && <li className="nav-item">
                <Link
                  href="/sales-executive/pipeline"
                  className={`nav-link ${isLinkActive("/sales-executive/pipeline") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-funnel"></i>
                  <span>Inquiries Pipeline</span>
                </Link>
              </li>}
              <li className="nav-item">
                <Link
                  href="/sales-executive/lead-dates"
                  className={`nav-link ${isLinkActive("/sales-executive/lead-dates") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-calendar2-heart-fill"></i>
                  <span>Inquiry Dates Manager</span>
                </Link>
              </li>
              {canNavigate("/sales-executive/follow-up") && <li className="nav-item">
                <Link
                  href="/sales-executive/follow-up"
                  className={`nav-link ${isLinkActive("/sales-executive/follow-up") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-telephone-outbound-fill"></i>
                  <span>Follow-Ups</span>
                </Link>
              </li>}
              {canNavigate("/sales-executive/km-logs") && (
                <li className="nav-item">
                  <Link
                    href="/sales-executive/km-logs"
                    className={`nav-link ${isLinkActive("/sales-executive/km-logs") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-speedometer2"></i>
                    <span>Petrol Allowance</span>
                  </Link>
                </li>
              )}
              {canNavigate("/sales-executive/call-recordings") && <li className="nav-item">
                <Link
                  href="/sales-executive/call-recordings"
                  className={`nav-link ${isLinkActive("/sales-executive/call-recordings") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-mic-fill"></i>
                  <span>Call Recordings</span>
                </Link>
              </li>}
              {canNavigate("/sales-executive/quotation") && <li className="nav-item">
                <Link
                  href="/sales-executive/quotation"
                  className={`nav-link ${isLinkActive("/sales-executive/quotation") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-file-earmark-spreadsheet-fill"></i>
                  <span>Send Quotation</span>
                </Link>
              </li>}
              <li className="nav-item">
                <Link
                  href="/sales-executive/deals"
                  className={`nav-link ${isLinkActive("/sales-executive/deals") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-trophy-fill"></i>
                  <span>Deals & Bookings</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-executive/invoice"
                  className={`nav-link ${isLinkActive("/sales-executive/invoice") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-receipt-cutoff"></i>
                  <span>Generate Invoice</span>
                </Link>
              </li>
            </ul>
          </>
        )}

        {/* ===================================================================
            2. SALES MANAGER MENU
            =================================================================== */}
        {userRole === "Sales Manager" && (
          <>
            <div className="nav-section-title">Main Menu</div>
            <ul className="sidebar-nav">
              <li className="nav-item">
                <Link
                  href="/sales-manager/dashboard"
                  className={`nav-link ${isLinkActive("/sales-manager/dashboard") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-grid-1x2-fill"></i>
                  <span>Dashboard</span>
                </Link>
              </li>
              {canNavigate("/sales-manager/leads") && (
                <li className="nav-item">
                  <Link
                    href="/sales-manager/leads"
                    className={`nav-link ${isLinkActive("/sales-manager/leads") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-funnel-fill"></i>
                    <span>Inquiries Pipeline</span>
                  </Link>
                </li>
              )}
              <li className="nav-item">
                <Link
                  href="/sales-manager/lead-dates"
                  className={`nav-link ${isLinkActive("/sales-manager/lead-dates") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-calendar2-heart-fill"></i>
                  <span>Inquiry Dates Manager</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-manager/follow-up"
                  className={`nav-link ${isLinkActive("/sales-manager/follow-up") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-telephone-outbound-fill"></i>
                  <span>Follow-Ups</span>
                </Link>
              </li>
              {canNavigate("/sales-manager/km-logs") && (
                <li className="nav-item">
                  <Link
                    href="/sales-manager/km-logs"
                    className={`nav-link ${isLinkActive("/sales-manager/km-logs") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-speedometer2"></i>
                    <span>Petrol Allowance</span>
                  </Link>
                </li>
              )}
              <li className="nav-item">
                <Link
                  href="/sales-manager/call-recordings"
                  className={`nav-link ${isLinkActive("/sales-manager/call-recordings") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-mic-fill"></i>
                  <span>Call Recordings</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-manager/my-call-recordings"
                  className={`nav-link ${isLinkActive("/sales-manager/my-call-recordings") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-cloud-arrow-up-fill"></i>
                  <span>Upload Call Recordings</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-manager/quotation"
                  className={`nav-link ${isLinkActive("/sales-manager/quotation") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-file-earmark-spreadsheet-fill"></i>
                  <span>Send Quotation</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-manager/deals"
                  className={`nav-link ${isLinkActive("/sales-manager/deals") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-trophy-fill"></i>
                  <span>Deals &amp; Bookings</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-manager/discount-approvals"
                  className={`nav-link ${isLinkActive("/sales-manager/discount-approvals") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-percent"></i>
                  <span>Discount Approvals</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-manager/price-approvals"
                  className={`nav-link ${isLinkActive("/sales-manager/price-approvals") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-check2-square"></i>
                  <span>Price Approvals</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-manager/invoice"
                  className={`nav-link ${isLinkActive("/sales-manager/invoice") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-receipt-cutoff"></i>
                  <span>Generate Invoice</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-manager/insurance"
                  className={`nav-link ${isLinkActive("/sales-manager/insurance") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-shield-check"></i>
                  <span>Insurance Reminders</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/sales-manager/insurance-records"
                  className={`nav-link ${isLinkActive("/sales-manager/insurance-records") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-file-earmark-medical-fill"></i>
                  <span>Insurance Records</span>
                </Link>
              </li>
            </ul>
          </>
        )}

        {/* ===================================================================
            3. BACKOFFICE MENU
            =================================================================== */}
        {(roleNorm === "receptionist" || roleNorm === "backoffice") && (
          <>
            <div className="nav-section-title">Backoffice</div>
            <ul className="sidebar-nav">
              <li className="nav-item">
                <Link
                  href="/receptionist/dashboard"
                  className={`nav-link ${isLinkActive("/receptionist/dashboard") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-door-open-fill"></i>
                  <span>Backoffice Dashboard</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/receptionist/leads"
                  className={`nav-link ${isLinkActive("/receptionist/leads") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-funnel-fill"></i>
                  <span>Inquiries Pipeline</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/receptionist/lead-dates"
                  className={`nav-link ${isLinkActive("/receptionist/lead-dates") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-calendar2-heart-fill"></i>
                  <span>Inquiry Dates Manager</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/receptionist/follow-up"
                  className={`nav-link ${isLinkActive("/receptionist/follow-up") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-telephone-outbound-fill"></i>
                  <span>Follow-Ups</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/receptionist/call-recordings"
                  className={`nav-link ${isLinkActive("/receptionist/call-recordings") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-mic-fill"></i>
                  <span>Call Recordings</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/receptionist/quotation"
                  className={`nav-link ${isLinkActive("/receptionist/quotation") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-file-earmark-spreadsheet-fill"></i>
                  <span>Send Quotation</span>
                </Link>
              </li>
              {canNavigate("/receptionist/deals") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/deals"
                    className={`nav-link ${isLinkActive("/receptionist/deals") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-trophy-fill"></i>
                    <span>Deals &amp; Bookings</span>
                  </Link>
                </li>
              )}
              {canNavigate("/receptionist/invoice") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/invoice"
                    className={`nav-link ${isLinkActive("/receptionist/invoice") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-receipt-cutoff"></i>
                    <span>Generate Invoice</span>
                  </Link>
                </li>
              )}
              {canNavigate("/receptionist/expense-detail") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/expense-detail"
                    className={`nav-link ${isLinkActive("/receptionist/expense-detail") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-journal-text"></i>
                    <span>Expense Details</span>
                  </Link>
                </li>
              )}
              <li className="nav-item">
                <Link
                  href="/receptionist/insurance"
                  className={`nav-link ${isLinkActive("/receptionist/insurance") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-shield-check"></i>
                  <span>Insurance Reminders</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/receptionist/insurance-records"
                  className={`nav-link ${isLinkActive("/receptionist/insurance-records") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-file-earmark-medical-fill"></i>
                  <span>Insurance Records</span>
                </Link>
              </li>
            </ul>

            <div className="nav-section-title">Vehicle Inventory</div>
            <ul className="sidebar-nav">
              {canNavigate("/receptionist/brand") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/brand"
                    className={`nav-link ${isLinkActive("/receptionist/brand") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-shield-shaded"></i>
                    <span>Brands</span>
                  </Link>
                </li>
              )}
              {canNavigate("/receptionist/model") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/model"
                    className={`nav-link ${isLinkActive("/receptionist/model") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-car-front-fill"></i>
                    <span>Models</span>
                  </Link>
                </li>
              )}
              {canNavigate("/receptionist/variant") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/variant"
                    className={`nav-link ${isLinkActive("/receptionist/variant") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-tag-fill"></i>
                    <span>Variants & Pricing</span>
                  </Link>
                </li>
              )}
              {canNavigate("/receptionist/update-price") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/update-price"
                    className={`nav-link ${isLinkActive("/receptionist/update-price") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-currency-rupee"></i>
                    <span>Update Price</span>
                  </Link>
                </li>
              )}
              {canNavigate("/receptionist/insurance-companies") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/insurance-companies"
                    className={`nav-link ${isLinkActive("/receptionist/insurance-companies") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-building-fill-check"></i>
                    <span>Insurance Companies</span>
                  </Link>
                </li>
              )}
              {canNavigate("/receptionist/lead-source") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/lead-source"
                    className={`nav-link ${isLinkActive("/receptionist/lead-source") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-diagram-3-fill"></i>
                    <span>Inquiry Sources</span>
                  </Link>
                </li>
              )}
            </ul>

            <div className="nav-section-title">Website &amp; CMS</div>
            <ul className="sidebar-nav">
              {canNavigate("/receptionist/blogs") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/blogs"
                    className={`nav-link ${isLinkActive("/receptionist/blogs") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-newspaper"></i>
                    <span>Blogs</span>
                  </Link>
                </li>
              )}
              {canNavigate("/receptionist/contacts") && (
                <li className="nav-item">
                  <Link
                    href="/receptionist/contacts"
                    className={`nav-link ${isLinkActive("/receptionist/contacts") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-envelope-paper-fill"></i>
                    <span>Contact Inquiries</span>
                  </Link>
                </li>
              )}
            </ul>
          </>
        )}

        {/* ===================================================================
            4. ACCOUNTANT MENU
            =================================================================== */}
        {userRole === "Accountant" && (
          <>
            <div className="nav-section-title">Finance & Billing</div>
            <ul className="sidebar-nav">
              <li className="nav-item">
                <Link
                  href="/accountant/dashboard"
                  className={`nav-link ${isLinkActive("/accountant/dashboard") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-calculator-fill"></i>
                  <span>Accounts Dashboard</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/accountant/leads"
                  className={`nav-link ${isLinkActive("/accountant/leads") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-funnel-fill"></i>
                  <span>Inquiries Pipeline</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/accountant/reports"
                  className={`nav-link ${isLinkActive("/accountant/reports") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-bar-chart-line-fill"></i>
                  <span>Financial Reports</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/accountant/invoice"
                  className={`nav-link ${isLinkActive("/accountant/invoice") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-receipt-cutoff"></i>
                  <span>Generate Invoice</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/accountant/invoice-approvals"
                  className={`nav-link ${isLinkActive("/accountant/invoice-approvals") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-check2-circle"></i>
                  <span>Invoice Approvals</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/accountant/expense-master"
                  className={`nav-link ${isLinkActive("/accountant/expense-master") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-wallet2"></i>
                  <span>Expense Master</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/accountant/expense-detail"
                  className={`nav-link ${isLinkActive("/accountant/expense-detail") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-journal-text"></i>
                  <span>Expense Details</span>
                </Link>
              </li>
            </ul>
          </>
        )}

        {/* ===================================================================
            5. SUPER ADMIN MENU (FULL SYSTEM ACCESS)
            =================================================================== */}
        {userRole === "Super Admin" && (
          <>
            <div className="nav-section-title">Main Menu</div>
            <ul className="sidebar-nav">
              <li className="nav-item">
                <Link
                  href="/admin/dashboard"
                  className={`nav-link ${isLinkActive("/admin/dashboard") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-grid-1x2-fill"></i>
                  <span>Dashboard</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/lead-dates"
                  className={`nav-link ${isLinkActive("/admin/leads/dates") || isLinkActive("/admin/lead-dates") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-calendar2-heart-fill"></i>
                  <span>Inquiry Dates Manager</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/leads"
                  className={`nav-link ${isLinkActive("/admin/leads") && !isLinkActive("/admin/leads/dates") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-funnel-fill"></i>
                  <span>Inquiries Pipeline</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/follow-up"
                  className={`nav-link ${isLinkActive("/admin/follow-up") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-telephone-outbound-fill"></i>
                  <span>Follow-Ups</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/quotation"
                  className={`nav-link ${isLinkActive("/admin/quotation") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-file-earmark-spreadsheet-fill"></i>
                  <span>Send Quotation</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/deals"
                  className={`nav-link ${isLinkActive("/admin/deals") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-trophy-fill"></i>
                  <span>Deals & Bookings</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/discount-approvals"
                  className={`nav-link ${isLinkActive("/admin/discount-approvals") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-percent"></i>
                  <span>Discount Approvals</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/price-approvals"
                  className={`nav-link ${isLinkActive("/admin/price-approvals") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-check2-square"></i>
                  <span>Price Approvals</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/invoice"
                  className={`nav-link ${isLinkActive("/admin/invoice") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-receipt-cutoff"></i>
                  <span>Generate Invoice</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/invoice-approvals"
                  className={`nav-link ${isLinkActive("/admin/invoice-approvals") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-check2-circle"></i>
                  <span>Invoice Approvals</span>
                </Link>
              </li>
              {canNavigate("/admin/km-logs") && (
                <li className="nav-item">
                  <Link
                    href="/admin/km-logs"
                    className={`nav-link ${isLinkActive("/admin/km-logs") ? "active" : ""}`}
                    onClick={onCloseMobile}
                  >
                    <i className="bi bi-speedometer2"></i>
                    <span>Petrol Allowance</span>
                  </Link>
                </li>
              )}
              <li className="nav-item">
                <Link
                  href="/admin/call-recordings"
                  className={`nav-link ${isLinkActive("/admin/call-recordings") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-mic-fill"></i>
                  <span>Call Recordings</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/users"
                  className={`nav-link ${isLinkActive("/admin/users") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-people-fill"></i>
                  <span>Users & Team</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/expense-detail"
                  className={`nav-link ${isLinkActive("/admin/expense-detail") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-journal-text"></i>
                  <span>Expense Details</span>
                </Link>
              </li>
            </ul>

            <div className="nav-section-title">Reports</div>
            <ul className="sidebar-nav">
              <li className="nav-item">
                <Link
                  href="/admin/reports"
                  className={`nav-link ${pathname === "/admin/reports" ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-bar-chart-line-fill"></i>
                  <span>Reports & Analytics</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/reports/staff-performance"
                  className={`nav-link ${isLinkActive("/admin/reports/staff-performance") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-person-lines-fill"></i>
                  <span>Staff Work Report</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/reports/overdue-followups"
                  className={`nav-link ${isLinkActive("/admin/reports/overdue-followups") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-calendar-x-fill"></i>
                  <span>Overdue Follow-Ups</span>
                </Link>
              </li>
            </ul>

            <div className="nav-section-title">Insurance</div>
            <ul className="sidebar-nav">
              <li className="nav-item">
                <Link
                  href="/admin/insurance"
                  className={`nav-link ${isLinkActive("/admin/insurance") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-shield-check"></i>
                  <span>Insurance Reminders</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/insurance-records"
                  className={`nav-link ${isLinkActive("/admin/insurance-records") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-file-earmark-medical-fill"></i>
                  <span>Insurance Records</span>
                </Link>
              </li>
            </ul>

            <div className="nav-section-title">Master Data</div>
            <ul className="sidebar-nav">
              <li className="nav-item">
                <Link
                  href="/admin/brand"
                  className={`nav-link ${isLinkActive("/admin/brand") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-shield-shaded"></i>
                  <span>Brands</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/model"
                  className={`nav-link ${isLinkActive("/admin/model") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-car-front-fill"></i>
                  <span>Models</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/variant"
                  className={`nav-link ${isLinkActive("/admin/variant") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-tag-fill"></i>
                  <span>Variants</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/update-price"
                  className={`nav-link ${isLinkActive("/admin/update-price") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-currency-rupee"></i>
                  <span>Update Price</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/insurance-companies"
                  className={`nav-link ${isLinkActive("/admin/insurance-companies") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-building-fill-check"></i>
                  <span>Insurance Companies</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/expense-master"
                  className={`nav-link ${isLinkActive("/admin/expense-master") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-wallet2"></i>
                  <span>Expense</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/lead-source"
                  className={`nav-link ${isLinkActive("/admin/lead-source") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-diagram-3-fill"></i>
                  <span>Inquiry Sources</span>
                </Link>
              </li>
            </ul>

            <div className="nav-section-title">Website & CMS</div>
            <ul className="sidebar-nav">
              <li className="nav-item">
                <Link
                  href="/admin/blogs"
                  className={`nav-link ${isLinkActive("/admin/blogs") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-newspaper"></i>
                  <span>Blogs</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/crm"
                  className={`nav-link ${isLinkActive("/admin/crm") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-file-earmark-richtext"></i>
                  <span>CRM (Useful Links)</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/contacts"
                  className={`nav-link ${isLinkActive("/admin/contacts") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-envelope-paper-fill"></i>
                  <span>Contact Inquiries</span>
                </Link>
              </li>
            </ul>

            <div className="nav-section-title">Management</div>
            <ul className="sidebar-nav">
              <li className="nav-item">
                <Link
                  href="/admin/logs"
                  className={`nav-link ${isLinkActive("/admin/logs") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-clock-history"></i>
                  <span>Activity Logs</span>
                </Link>
              </li>
              <li className="nav-item">
                <Link
                  href="/admin/app-version"
                  className={`nav-link ${isLinkActive("/admin/app-version") ? "active" : ""}`}
                  onClick={onCloseMobile}
                >
                  <i className="bi bi-phone-flip"></i>
                  <span>App Version</span>
                </Link>
              </li>
            </ul>
          </>
        )}

        {/* Account & Profile Menu - Universal for all roles/panels */}
        <div className="nav-section-title">Account</div>
        <ul className="sidebar-nav">
          <li className="nav-item">
            <Link
              href="/admin/profile"
              className={`nav-link ${isLinkActive("/admin/profile") ? "active" : ""}`}
              onClick={onCloseMobile}
            >
              <i className="bi bi-person-badge-fill"></i>
              <span>My Profile</span>
            </Link>
          </li>
        </ul>
      </div>

      {/* Sidebar User Profile Footer */}
      <div className="sidebar-footer">
        <div className="sidebar-user-card">
          <Link
            href="/admin/profile"
            className="d-flex align-items-center gap-2 text-decoration-none sidebar-link"
            onClick={onCloseMobile}
            title="View & Manage Profile"
          >
            <div className="sidebar-box"
              style={{ background: getRoleBadgeGradient() }}
            >
              {currentUser?.name ? currentUser.name.charAt(0).toUpperCase() : "A"}
            </div>
            <div className="sidebar-user-info ui-box-9">
              <h6 className="sidebar-user-name text-truncate mb-0">{currentUser?.name || "Alexander Vance"}</h6>
              <p className="sidebar-user-role text-truncate mb-0">{displayRoleName}</p>
            </div>
          </Link>
          <button
            disabled={isPending("logout")}
            type="button"
            className="btn btn-link text-secondary p-0 border-0"
            title="Sign Out"
            onClick={(e) => run("logout", () => handleLogout(e))}
          >
            {isPending("logout") ? <CustomLoader variant="inline" /> : <i className="bi bi-box-arrow-right fs-5"></i>}
          </button>
        </div>
      </div>

    </aside>
  );
}
