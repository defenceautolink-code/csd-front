"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "./Toast";
import { hasPermission, hasRole, clearAuthSession, formatRoleDisplayName } from "@/utils/auth";
import { getSidebarPages } from "@/utils/sidebarPages";
import CustomLoader from "@/components/common/CustomLoader";
import useAsyncAction from "@/utils/useAsyncAction";

export default function Header({ onToggleSidebar, onQuickAddLead }) {
  const { run, isPending } = useAsyncAction();
  const router = useRouter();
  const { showToast } = useToast();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const profileRef = useRef(null);
  const searchRef = useRef(null);
  const searchInputRef = useRef(null);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setShowProfileMenu(false);
      }
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setIsSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const [currentUser, setCurrentUser] = useState(null);
  const [mounted, setMounted] = useState(false);

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  const sidebarPages = React.useMemo(() => {
    return getSidebarPages(currentUser);
  }, [currentUser]);

  const filteredPages = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sidebarPages;
    return sidebarPages.filter((item) => {
      const matchTitle = item.title?.toLowerCase().includes(q);
      const matchSection = item.section?.toLowerCase().includes(q);
      const matchPath = item.path?.toLowerCase().includes(q);
      const matchKeywords = item.keywords && item.keywords.some((k) => k.toLowerCase().includes(q));
      return matchTitle || matchSection || matchPath || matchKeywords;
    });
  }, [sidebarPages, searchQuery]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [searchQuery]);

  const navigateToPage = (item) => {
    if (!item) return;
    setIsSearchOpen(false);
    setSearchQuery("");
    router.push(item.path);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIsSearchOpen(true);
      setSelectedIndex((prev) => (prev + 1 < filteredPages.length ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIsSearchOpen(true);
      setSelectedIndex((prev) => (prev - 1 >= 0 ? prev - 1 : Math.max(0, filteredPages.length - 1)));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filteredPages.length > 0 && filteredPages[selectedIndex]) {
        navigateToPage(filteredPages[selectedIndex]);
      }
    } else if (e.key === "Escape") {
      setIsSearchOpen(false);
      searchInputRef.current?.blur();
    }
  };

  useEffect(() => {
    setMounted(true);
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

  const handleSignOut = async (e) => {
    e.preventDefault();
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
    setShowProfileMenu(false);
    router.push("/login");
  };

  const canCreateLead = hasPermission("lead.create", currentUser) || hasRole(["admin", "manager"], currentUser);

  return (
    <header className="app-header">
      <div className="header-left">
        <button
          className="header-toggle-btn"
          id="sidebarToggleBtn"
          aria-label="Toggle Navigation Sidebar"
          onClick={onToggleSidebar}
        >
          <i className="bi bi-list"></i>
        </button>
        <div className="header-search position-relative" ref={searchRef}>
          <i className="bi bi-search"></i>
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search sidebar pages..."
            aria-label="Search sidebar pages"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            onFocus={() => setIsSearchOpen(true)}
            onKeyDown={handleSearchKeyDown}
          />
          <span
            className="search-shortcut ui-box-clickable"
            title="Press ⌘K or Ctrl+K to search"
            onClick={() => {
              searchInputRef.current?.focus();
              setIsSearchOpen(true);
            }}
          >
            ⌘K
          </span>

          {/* Searchable Sidebar Pages Dropdown */}
          {isSearchOpen && (
            <div
              className="sidebar-search-results shadow-lg header-box"
            >
              <div
                className="d-flex align-items-center justify-content-between px-2 py-1 mb-1 border-bottom header-box-2"
              >
                <span className="text-white small fw-semibold header-text">
                  Sidebar Pages ({filteredPages.length})
                </span>
                <span className="text-white-50 ui-text-fs-10">
                  Press <kbd className="header-el">↵</kbd> to open
                </span>
              </div>

              {filteredPages.length === 0 ? (
                <div className="text-center py-4 px-3 text-muted">
                  <i className="bi bi-search fs-4 d-block mb-2 opacity-50"></i>
                  <div className="small fw-semibold text-white">No pages found</div>
                  <div className="ui-note-fs-12">No sidebar page matches &quot;{searchQuery}&quot;</div>
                </div>
              ) : (
                <div className="d-flex flex-column gap-1">
                  {filteredPages.map((page, index) => {
                    const isSelected = index === selectedIndex;
                    return (
                      <div
                        key={page.path}
                        className={`d-flex align-items-center justify-content-between p-2 rounded-2 header-box-3 ${isSelected ? "header-box-4" : "header-box-5"}`}
                        onMouseEnter={() => setSelectedIndex(index)}
                        onClick={() => navigateToPage(page)}
                      >
                        <div className="d-flex align-items-center overflow-hidden ui-box-9">
                          <div className="d-flex flex-column ui-box-9">
                            <span
                              className={`text-truncate fw-semibold ui-box-fs-13-3 ${isSelected ? "ui-label-color" : "header-text-2"}`}
                            >
                              {page.title}
                            </span>
                            <span
                              className="text-truncate header-text-3"
                            >
                              {page.section}
                            </span>
                          </div>
                        </div>
                        <div className="d-flex align-items-center gap-1 flex-shrink-0 ms-2">
                          <span
                            className="badge text-truncate header-text-4"
                          >
                            {page.path}
                          </span>
                          <i
                            className={`bi bi-arrow-right-short header-icon ${isSelected ? "ui-text-color" : "header-icon-2"}`}
                          ></i>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="header-right">
        {/* Quick Add Action removed as per requirement */}
        {mounted && currentUser?.role === "Sales Executive" ? (
          <button
            className="btn btn-sm btn-outline-primary d-none d-sm-inline-flex align-items-center gap-1 text-white"
            onClick={() => {
              router.push("/sales-executive/leads");
            }}
          >
            <i className="bi bi-funnel-fill me-1"></i>
            <span>My Inquiries</span>
          </button>
        ) : null}

        {/* User Profile Dropdown */}
        <div className="dropdown position-relative" ref={profileRef}>
          <button
            className="header-profile-btn d-flex align-items-center gap-2 border-0 bg-transparent p-0"
            type="button"
            onClick={() => {
              setShowProfileMenu(!showProfileMenu);
            }}
          >
            <div className={`header-box-6 ${mounted && currentUser?.role === "Sales Executive" ? "header-box-7" : "header-box-8"}`}
            >
              {mounted && currentUser?.name ? currentUser.name.charAt(0).toUpperCase() : "A"}
            </div>
            <div className="header-profile-info d-none d-md-flex flex-column text-start">
              <span className="header-profile-name text-white fw-bold small">
                {mounted ? (currentUser?.name || "Admin User") : "Admin User"}
              </span>
              <span className="header-profile-role header-text-5">
                {mounted ? formatRoleDisplayName(currentUser?.role || "Super Admin") : "Super Admin"}
              </span>
            </div>
            <i className="bi bi-chevron-down fs-7 header-icon-3"></i>
          </button>

          {showProfileMenu && (
            <div
              className="dropdown-menu dropdown-menu-end shadow-lg p-2 show header-box-9"
            >
              <div className="p-2 border-bottom" style={{ borderColor: "var(--border-color) !important" }}>
                <p className="mb-0 fw-bold ui-box-color">{currentUser?.name || "Alexander Vance"}</p>
                <span className="text-muted small">{currentUser?.email || "user@carcrm.com"}</span>
              </div>
              <div className="pt-2">
                <Link
                  className="dropdown-item py-2 d-flex align-items-center ui-box-color"
                  href="/admin/profile"
                  onClick={() => setShowProfileMenu(false)}
                >
                  <i className="bi bi-person me-2 text-primary"></i> My Profile
                </Link>
                <hr className="dropdown-divider my-1 header-divider" />
                <a
                  aria-disabled={isPending("signOut")}
                  className="dropdown-item py-2 d-flex align-items-center text-danger"
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    run("signOut", () => handleSignOut(e));
                  }}
                >
                  {isPending("signOut") ? <CustomLoader variant="inline" className="me-2" /> : <i className="bi bi-box-arrow-right me-2"></i>} Sign Out
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
