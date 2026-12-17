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
          className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
          title="Click to view today's bookings in Deals & Bookings"
        >
          <div className="d-flex align-items-center justify-content-between mb-2">
            <span
              className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
            >
              TODAY&apos;S BOOKINGS
            </span>
            <span
              className="badge fw-bold px-2 py-1 rounded-pill booking-kpi-cards-text"
            >
              Today
            </span>
          </div>
          <div className="fw-bolder booking-kpi-cards-box">
            {isLoadingStats ? "..." : (kpis.today_bookings ?? 0)}
          </div>
          <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
            <i className="bi bi-calendar-check text-info"></i> View Today&apos;s Deals
          </div>
        </Link>
      </div>

      {/* THIS MONTH'S BOOKINGS */}
      <div className="col">
        <Link
          href={monthHref}
          className="card h-100 border rounded-4 p-3 bg-white shadow-sm text-decoration-none text-dark ui-link-clickable"
          title="Click to view this month's bookings in Deals & Bookings"
        >
          <div className="d-flex align-items-center justify-content-between mb-2">
            <span
              className="text-muted fw-bold text-uppercase small ui-text-fs-12-spaced"
            >
              THIS MONTH BOOKINGS
            </span>
            <span
              className="badge fw-bold px-2 py-1 rounded-pill booking-kpi-cards-text-2"
            >
              {monthShortLabel}
            </span>
          </div>
          <div className="fw-bolder booking-kpi-cards-box-2">
            {isLoadingStats ? "..." : (kpis.month_bookings ?? 0)}
          </div>
          <div className="text-muted small mt-2 d-flex align-items-center gap-1 ui-box-fs-12">
            <i className="bi bi-calendar-range text-primary"></i> Monthly Bookings
          </div>
        </Link>
      </div>
    </>
  );
}
