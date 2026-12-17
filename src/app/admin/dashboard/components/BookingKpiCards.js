"use client";

import React from "react";
import Link from "next/link";

const formatLocalYmd = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export default function BookingKpiCards({ dealsPath = "/admin/deals", kpis = {}, isLoadingStats = false }) {
  const now = new Date();
  const todayStr = formatLocalYmd(now);
  const monthStartStr = formatLocalYmd(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEndStr = formatLocalYmd(new Date(now.getFullYear(), now.getMonth() + 1, 0));

  const todayHref = `${dealsPath}?start_date=${todayStr}&end_date=${todayStr}`;
  const monthHref = `${dealsPath}?start_date=${monthStartStr}&end_date=${monthEndStr}`;
  const monthShortLabel = now.toLocaleDateString("en-IN", { month: "short" });

  return (
    <>
      {/* TODAY'S BOOKINGS */}
      <div className="col">
        <Link
          href={todayHref}
          className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark"
          style={{ transition: "transform 0.15s ease, box-shadow 0.15s ease", cursor: "pointer" }}
          title="Click to view today's bookings in Deals & Bookings"
        >
          <div className="d-flex align-items-center justify-content-between mb-2">
            <span
              className="text-muted fw-bold text-uppercase small"
              style={{ fontSize: "0.72rem", letterSpacing: "0.5px" }}
            >
              TODAY&apos;S BOOKINGS
            </span>
            <span
              className="badge fw-bold px-2 py-1 rounded-pill"
              style={{ backgroundColor: "#E0F2FE", color: "#0284C7", fontSize: "0.7rem" }}
            >
              Today
            </span>
          </div>
          <div className="fw-bolder" style={{ fontSize: "1.9rem", lineHeight: "1", color: "#0284C7" }}>
            {isLoadingStats ? "..." : (kpis.today_bookings ?? 0)}
          </div>
          <div className="text-muted small mt-2 d-flex align-items-center gap-1" style={{ fontSize: "0.75rem" }}>
            <i className="bi bi-calendar-check text-info"></i> View Today&apos;s Deals
          </div>
        </Link>
      </div>

      {/* THIS MONTH'S BOOKINGS */}
      <div className="col">
        <Link
          href={monthHref}
          className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark"
          style={{ transition: "transform 0.15s ease, box-shadow 0.15s ease", cursor: "pointer" }}
          title="Click to view this month's bookings in Deals & Bookings"
        >
          <div className="d-flex align-items-center justify-content-between mb-2">
            <span
              className="text-muted fw-bold text-uppercase small"
              style={{ fontSize: "0.72rem", letterSpacing: "0.5px" }}
            >
              THIS MONTH BOOKINGS
            </span>
            <span
              className="badge fw-bold px-2 py-1 rounded-pill"
              style={{ backgroundColor: "#EEF2FF", color: "#4F46E5", fontSize: "0.7rem" }}
            >
              {monthShortLabel}
            </span>
          </div>
          <div className="fw-bolder" style={{ fontSize: "1.9rem", lineHeight: "1", color: "#4F46E5" }}>
            {isLoadingStats ? "..." : (kpis.month_bookings ?? 0)}
          </div>
          <div className="text-muted small mt-2 d-flex align-items-center gap-1" style={{ fontSize: "0.75rem" }}>
            <i className="bi bi-calendar-range text-primary"></i> Monthly Bookings
          </div>
        </Link>
      </div>
    </>
  );
}
