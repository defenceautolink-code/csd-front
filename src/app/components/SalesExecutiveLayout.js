"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useToast } from "./Toast";
import { clearAuthSession, getClientAuthCache, setClientAuthCache } from "@/utils/auth";
import CustomLoader from "@/components/common/CustomLoader";

function SalesExecutiveLayoutInner({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { showToast } = useToast();
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthorized, setIsAuthorized] = useState(() => {
    if (typeof window === "undefined") return false;
    const cached = getClientAuthCache();
    if (cached && localStorage.getItem("auth_token") === cached.token) {
      return true;
    }
    return false;
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("auth_token");
      const userStr = localStorage.getItem("user");
      if (!token || !userStr) {
        clearAuthSession();
        setIsAuthorized(false);
        router.replace("/login");
        return;
      }
      try {
        const user = JSON.parse(userStr);
        setCurrentUser(user);
        setClientAuthCache(token, user);
        setIsAuthorized(true);
      } catch (e) {
        console.error(e);
        clearAuthSession();
        setIsAuthorized(false);
        router.replace("/login");
      }
    }
  }, [router]);

  const handleLogout = () => {
    clearAuthSession();
    showToast("Logged out successfully.", "info");
    setTimeout(() => {
      router.push("/login");
    }, 300);
  };

  if (!isAuthorized) {
    return (
      <CustomLoader variant="page" tone="dark" delay={0} text="Authenticating session..." />
    );
  }

  return (
    <div className="se-portal-root sales-executive-layout-box">
      {/* Top Navigation Bar */}
      <nav className="navbar navbar-expand-lg navbar-dark border-bottom px-3 px-md-4 py-2 sales-executive-layout-nav">
        <div className="container-fluid px-0 d-flex align-items-center justify-content-between">
          {/* Brand Logo & Title */}
          <Link href="/sales-executive/leads" className="navbar-brand d-flex align-items-center gap-2 text-decoration-none">
            <div className="sales-executive-layout-box-2">
              <i className="bi bi-shield-check text-white fs-5"></i>
            </div>
            <div className="d-flex flex-column">
              <span className="fw-bold text-white fs-6 lh-sm">Defence Autolink</span>
              <span className="small fw-semibold sales-executive-layout-text">
                SALES EXECUTIVE PORTAL
              </span>
            </div>
          </Link>

          {/* Center Navigation Links */}
          <div className="d-none d-md-flex align-items-center gap-3">
            <Link
              href="/sales-executive/leads"
              className={`btn btn-sm px-3 rounded-pill fw-medium ${
                pathname?.startsWith("/sales-executive/leads")
                  ? "btn-primary shadow-sm"
                  : "btn-outline-secondary text-light border-0"
              }`}
            >
              <i className="bi bi-person-lines-fill me-1"></i>
              My Assigned Inquiries
            </Link>
          </div>

          {/* Right User Card & Logout */}
          <div className="d-flex align-items-center gap-3">
            <div className="d-flex align-items-center gap-2 px-3 py-1 rounded-pill sales-executive-layout-box-3">
              <div className="sales-executive-layout-box-4"
              >
                {currentUser?.name ? currentUser.name.charAt(0).toUpperCase() : "S"}
              </div>
              <div className="d-none d-sm-block text-start">
                <div className="fw-bold text-white small lh-1">{currentUser?.name || "Sales Executive"}</div>
                <div className="sales-executive-layout-box-5">
                  ● Active
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-outline-danger btn-sm rounded-pill px-3 d-flex align-items-center gap-1"
              onClick={handleLogout}
              title="Sign Out"
            >
              <i className="bi bi-box-arrow-right"></i>
              <span className="d-none d-sm-inline">Sign Out</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="container-fluid px-3 px-md-4 py-4">{children}</main>
    </div>
  );
}

export default function SalesExecutiveLayout({ children }) {
  return <SalesExecutiveLayoutInner>{children}</SalesExecutiveLayoutInner>;
}
