"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter, usePathname } from "next/navigation";
import AdminLayout from "@/app/components/AdminLayout";
import { quotationApi } from "@/lib/quotationApi";
import api from "@/lib/axios";
import { useToast } from "@/app/components/Toast";
import ConvertDealModal from "@/app/admin/leads/ConvertDealModal";

export default function QuotationDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const { showToast } = useToast();
  const quotationId = params.id;

  const baseQuotationPath = pathname?.startsWith("/sales-manager")
    ? "/sales-manager/quotation"
    : pathname?.startsWith("/receptionist")
      ? "/receptionist/quotation"
      : pathname?.startsWith("/sales-executive")
        ? "/sales-executive/quotation"
        : "/admin/quotation";

  const homePath = pathname?.startsWith("/sales-manager")
    ? "/sales-manager/dashboard"
    : pathname?.startsWith("/receptionist")
      ? "/receptionist/dashboard"
      : pathname?.startsWith("/sales-executive")
        ? "/sales-executive/dashboard"
        : "/admin/dashboard";

  const [quotation, setQuotation] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Convert to Deal State
  const [showConvertDealModal, setShowConvertDealModal] = useState(false);
  const [dealConvertLead, setDealConvertLead] = useState(null);

  // Send Email Modal State
  const [showSendModal, setShowSendModal] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [customSubject, setCustomSubject] = useState("");
  const [customMessage, setCustomMessage] = useState("");
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  // Fetch Quotation Data
  const fetchQuotation = async () => {
    setIsLoading(true);
    try {
      const res = await quotationApi.getQuotation(quotationId);
      if (res && res.status && res.data) {
        setQuotation(res.data);
        setRecipientEmail(res.data.customer_email || "");
        const cleanSub = (res.data.subject || "").replace(/^Official Vehicle Quotation\s*[–-]?\s*/i, "").trim();
        setCustomSubject(`Official Vehicle Quotation: ${cleanSub || "Defence Autolink"} [${res.data.quotation_number}]`);
      }
    } catch (error) {
      console.error("Fetch quotation error:", error);
      showToast(error.response?.data?.message || "Failed to load quotation details.", "error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (quotationId) {
      fetchQuotation();
    }
  }, [quotationId]);

  // Print Handler: Updates status to 'print' on backend and prints
  const handlePrint = async () => {
    if (!quotation) return;

    try {
      await quotationApi.updateStatus(quotation.id, "print");
      setQuotation((prev) => ({ ...prev, status: "print" }));
      showToast("Quotation marked as Printed.", "info");
    } catch (err) {
      console.error("Status update error on print:", err);
    }

    if (typeof window !== "undefined") {
      window.print();
    }
  };

  // Direct Send Email Handler: Sends PDF directly without popup modal
  const handleDirectSendQuotationEmail = async () => {
    const targetEmail = (recipientEmail || quotation.customer_email || quotation.lead?.email || "").trim();
    if (!targetEmail) {
      showToast("Customer email address is required to send the quotation. Please edit the customer lead to add an email.", "warning");
      return;
    }

    setIsSendingEmail(true);
    try {
      const res = await quotationApi.sendQuotationEmail(quotation.id, {
        recipient_email: targetEmail,
        custom_subject: customSubject.trim() || undefined,
        custom_message: customMessage.trim() || undefined,
      });

      if (res && res.status) {
        showToast(res.message || `Quotation PDF sent successfully to ${targetEmail}!`, "success");
        setShowSendModal(false);
        setQuotation((prev) => ({ ...prev, status: "sent" }));

        fetchQuotation();
      } else {
        showToast(res?.message || "Failed to send quotation email.", "error");
      }
    } catch (error) {
      console.error("Send email error:", error);
      showToast(error.response?.data?.message || "Failed to send quotation email.", "error");
    } finally {
      setIsSendingEmail(false);
    }
  };

  // Convert to Deal Handler
  const handleOpenConvertDeal = async () => {
    if (!quotation) return;

    let leadId = quotation.lead_id || quotation.lead?.id;
    let baseLead = quotation.lead || {};

    if (!leadId) {
      try {
        const phone = (quotation.customer_phone || "").trim();
        const email = (quotation.customer_email || "").trim();
        const searchRes = await api.get(`/leads?search=${encodeURIComponent(phone || email || quotation.customer_name || "")}`);
        const found = searchRes?.data?.data?.find(
          (l) => (phone && l.phone === phone) || (email && l.email === email) || (quotation.customer_name && l.name?.toLowerCase() === quotation.customer_name.toLowerCase())
        );
        if (found) {
          leadId = found.id;
          baseLead = found;
        } else {
          // Auto create a customer lead record so conversion can link properly
          const createRes = await api.post("/leads", {
            name: quotation.customer_name || "Customer",
            phone: quotation.customer_phone || "9800000000",
            email: quotation.customer_email || null,
            model_variant: modelSpec || "Standard",
            brand_name: carName || "Vehicle",
            status_name: "Quotation Sent",
          });
          const createdLead = createRes?.data?.data || createRes?.data;
          if (createdLead?.id) {
            leadId = createdLead.id;
            baseLead = createdLead;
          }
        }
      } catch (err) {
        console.error("Auto resolve lead error:", err);
      }
    }

    const targetLead = {
      ...baseLead,
      id: leadId,
      name: quotation.customer_name || baseLead.name || "",
      phone: quotation.customer_phone || baseLead.phone || "",
      email: quotation.customer_email || baseLead.email || "",
      model_variant: modelSpec || baseLead.model_variant || "",
      brand_name: carName || baseLead.brand_name || "",
      quotation_id: quotation.id,
      total_deal_amount: quotation.grand_total,
      budget: quotation.grand_total,
      assigned_to: baseLead.assigned_to || quotation.created_by,
      assigned_user_name: baseLead.assigned_user_name || executiveName,
    };

    setDealConvertLead(targetLead);
    setShowConvertDealModal(true);
  };

  const handleDelete = async () => {
    if (!window.confirm("Are you sure you want to delete this quotation?")) return;
    try {
      const res = await api.delete(`/quotations/${params.id}`);
      if (res.data?.status) {
        showToast("Quotation deleted successfully!", "success");
        router.push(baseQuotationPath);
      } else {
        showToast(res.data?.message || "Failed to delete quotation.", "error");
      }
    } catch (err) {
      console.error("Delete error:", err);
      showToast("An error occurred while deleting quotation.", "error");
    }
  };

  // Status Badge Helper
  const getStatusBadge = (status) => {
    const s = (status || "pending").toLowerCase();
    switch (s) {
      case "sent":
      case "send":
        return (
          <span className="badge bg-info text-dark fs-6 px-3 py-1">
            <i className="bi bi-send-check-fill me-1"></i>Sent
          </span>
        );
      case "print":
      case "printed":
        return (
          <span className="badge text-white fs-6 px-3 py-1" style={{ backgroundColor: "#6366f1" }}>
            <i className="bi bi-printer-fill me-1"></i>Print
          </span>
        );
      case "accepted":
        return (
          <span className="badge bg-success fs-6 px-3 py-1">
            <i className="bi bi-check-circle-fill me-1"></i>Accepted
          </span>
        );
      case "rejected":
        return (
          <span className="badge bg-danger fs-6 px-3 py-1">
            <i className="bi bi-x-circle-fill me-1"></i>Rejected
          </span>
        );
      case "expired":
        return <span className="badge bg-secondary fs-6 px-3 py-1">Expired</span>;
      case "pending":
      case "draft":
      default:
        return (
          <span className="badge bg-warning text-dark fs-6 px-3 py-1">
            <i className="bi bi-clock-history me-1"></i>Pending
          </span>
        );
    }
  };

  // Format date helper: returns "DD/MM/YYYY"
  const formatDisplayDate = (d) => {
    if (!d) return "";
    try {
      const dateStr = String(d).split("T")[0];
      const parts = dateStr.split("-");
      if (parts.length === 3) {
        const year = parts[0];
        const month = parts[1];
        const day = parts[2];
        return `${day}/${month}/${year}`;
      }
    } catch (e) {}
    return String(d);
  };

  if (isLoading) {
    return (
      <AdminLayout>
        <div className="page-body text-center py-5">
          <div className="spinner-border text-primary" role="status"></div>
          <p className="text-secondary mt-2 small">Loading Quotation sheet...</p>
        </div>
      </AdminLayout>
    );
  }

  if (!quotation) {
    return (
      <AdminLayout>
        <div className="page-body">
          <div className="card shadow-sm p-5 text-center my-4">
            <h4 className="text-dark fw-bold">Quotation Not Found</h4>
            <p className="text-secondary small mb-3">
              The requested quotation does not exist or you don't have permission to access it.
            </p>
            <div>
              <Link href={baseQuotationPath} className="btn btn-primary btn-sm px-4">
                <i className="bi bi-arrow-left me-1"></i> Back to Quotations
              </Link>
            </div>
          </div>
        </div>
      </AdminLayout>
    );
  }

  // ----------------------------------------------------
  // EXTRACT DEALERSHIP PARAMETERS FROM QUOTATION & ITEMS
  // ----------------------------------------------------
  const firstItem = quotation.items?.[0] || {};

  // 1. CAR and MODEL
  let carName = "";
  let modelSpec = "";
  if (firstItem.item_name && firstItem.item_name.includes("–")) {
    const parts = firstItem.item_name.split("–");
    carName = parts[0]?.trim() || "";
    modelSpec = parts[1]?.trim() || "";
  } else if (firstItem.item_name && firstItem.item_name.includes("-")) {
    const parts = firstItem.item_name.split("-");
    carName = parts[0]?.trim() || "";
    modelSpec = parts[1]?.trim() || "";
  } else if (quotation.subject) {
    const cleanSubj = quotation.subject.replace(/^Official Vehicle Quotation\s*[–-]?\s*/i, "").trim();
    const parenMatch = cleanSubj.match(/^(.*?)\s*\((.*?)\)$/);
    if (parenMatch) {
      carName = parenMatch[1]?.trim() || "";
      modelSpec = parenMatch[2]?.trim() || "";
    } else {
      carName = cleanSubj;
      modelSpec = "STANDARD";
    }
  }

  // 2. FUEL / VARIANT
  let variantFuel = "PETROL";
  if (firstItem.description && firstItem.description.includes("Fuel / Variant Type:")) {
    variantFuel = firstItem.description.replace(/.*Fuel \/ Variant Type:\s*/i, "").trim() || "PETROL";
  }

  // 3. PARAMETER VALUES
  const csdPrice = firstItem.unit_price && Number(firstItem.unit_price) > 0 ? Number(firstItem.unit_price).toLocaleString("en-IN") : "0";

  const getItemVal = (...patterns) => {
    for (const pattern of patterns) {
      const it = quotation.items?.find((item) =>
        item.item_name && item.item_name.toLowerCase().includes(pattern.toLowerCase())
      );
      if (it && it.unit_price !== undefined && it.unit_price !== null && Number(it.unit_price) > 0) {
        return Number(it.unit_price).toLocaleString("en-IN");
      }
    }
    return "0";
  };

  const hasItem = (...patterns) =>
    patterns.some((pattern) =>
      quotation.items?.some(
        (item) => item.item_name && item.item_name.toLowerCase().includes(pattern.toLowerCase())
      )
    );

  const gjRto = getItemVal("Gujarat RTO", "Gujarat State RTO", "GJ RTO");
  const bhRto = getItemVal("BH RTO", "BH Series");
  const crtm = getItemVal("CRTM");
  const rtoRows = [
    hasItem("Gujarat RTO", "Gujarat State RTO", "GJ RTO") && { label: "GUJARAT RTO", value: gjRto },
    hasItem("BH RTO", "BH Series") && { label: "BH RTO", value: bhRto },
    hasItem("CRTM") && { label: "CRTM", value: crtm },
  ].filter(Boolean);
  if (rtoRows.length === 0) {
    rtoRows.push({ label: "GUJARAT RTO", value: gjRto });
  }
  const insurance = getItemVal("Insurance");
  const accessories = getItemVal("Accessories");
  const amc = getItemVal("AMC");
  const msRewardsItem = getItemVal("MS Rewards", "M.S REWORD");
  const msReward = msRewardsItem !== "0"
    ? msRewardsItem
    : (firstItem.discount && Number(firstItem.discount) > 0 ? Number(firstItem.discount).toLocaleString("en-IN") : "0");
  const serviceCharge = getItemVal("Service Charge");
  const modelDifference = getItemVal("Model Difference");
  const transportation = getItemVal("Transportation");

  const displayDate = formatDisplayDate(quotation.quotation_date);
  const clientName = quotation.customer_name || "";
  const clientPhone = quotation.customer_phone || quotation.lead?.phone || "";
  const grandTotal = Number(quotation.grand_total || 0);

  // Executive info
  const executiveName = quotation.creator?.name || "Admin User";
  const executivePhone = quotation.creator?.phone || "98000 11111";

  return (
    <AdminLayout>
      {/* =========================================================================
          PRINT-ONLY STYLESHEET: Clean Single-Page A4 Dealership Grid Sheet
          ========================================================================= */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 4mm 8mm;
          }
          html, body {
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          body * {
            visibility: hidden !important;
          }
          .app-sidebar,
          .app-header,
          .page-header-wrapper,
          aside,
          header,
          nav,
          .no-print,
          .modal,
          .modal-backdrop-custom {
            display: none !important;
          }
          .app-main-content,
          .page-body,
          .container-fluid,
          .row {
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            display: block !important;
          }
          #printableQuoteCard,
          #printableQuoteCard * {
            visibility: visible !important;
          }
          #printableQuoteCard {
            position: relative !important;
            width: 100% !important;
            max-width: 100% !important;
            min-height: auto !important;
            margin: 0 !important;
            padding: 6px 12px !important;
            background: #ffffff !important;
            box-shadow: none !important;
            border: none !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            page-break-after: avoid !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          #printableQuoteCard .quotation-print-header {
            margin-bottom: 6px !important;
            padding-bottom: 4px !important;
          }
          #printableQuoteCard .quotation-print-header img {
            height: 62px !important;
          }
          #printableQuoteCard .quotation-print-office {
            margin-top: 4px !important;
            font-size: 0.72rem !important;
            line-height: 1.3 !important;
          }
          #printableQuoteCard .quotation-print-meta {
            margin-top: 6px !important;
            margin-bottom: 6px !important;
          }
          #printableQuoteCard .quotation-grid-table th {
            padding: 6px 10px !important;
            font-size: 0.8rem !important;
          }
          #printableQuoteCard .quotation-grid-table td {
            padding: 4.5px 10px !important;
            font-size: 0.8rem !important;
          }
          #printableQuoteCard .quotation-print-terms {
            margin-top: 8px !important;
            padding: 6px 10px !important;
            font-size: 0.72rem !important;
            line-height: 1.32 !important;
          }
          #printableQuoteCard .quotation-print-exec {
            margin-top: 8px !important;
            padding-top: 6px !important;
            font-size: 0.76rem !important;
          }
          #printableQuoteCard .quotation-print-branches {
            margin-top: 6px !important;
            padding-top: 5px !important;
            font-size: 0.71rem !important;
            line-height: 1.32 !important;
          }
        }
        :global(.quotation-grid-table),
        :global(.quotation-grid-table > :not(caption) > * > *) {
          --bs-table-bg: transparent !important;
          --bs-table-accent-bg: transparent !important;
          background-color: transparent !important;
        }
      `}</style>

      <div className="page-body pb-5">
        {/* Navigation Breadcrumbs & Header Actions */}
        <div className="page-header-wrapper mb-4 no-print">
          <div>
            <ul className="breadcrumb-custom">
              <li className="breadcrumb-item">
                <Link href={homePath}>Home</Link>
              </li>
              <li className="breadcrumb-item">
                <Link href={baseQuotationPath}>Quotations</Link>
              </li>
              <li className="breadcrumb-item active">{quotation.quotation_number}</li>
            </ul>
            <div className="d-flex align-items-center gap-3 mt-1 flex-wrap">
              <h1 className="page-title mb-0">{quotation.quotation_number}</h1>
              {getStatusBadge(quotation.status)}
            </div>
          </div>

          <div className="page-header-actions d-flex align-items-center gap-2 flex-wrap">
            <Link href={baseQuotationPath} className="btn btn-outline-custom">
              <i className="bi bi-arrow-left me-1"></i>
              <span>All Quotes</span>
            </Link>

            {!(
              Boolean(quotation?.deal_id || quotation?.lead?.deal_id) ||
              String(quotation?.status || "").toLowerCase().includes("convert") ||
              String(quotation?.status || "").toLowerCase().includes("booking") ||
              String(quotation?.status || "").toLowerCase().includes("accepted") ||
              String(quotation?.lead?.status_name || quotation?.lead?.status?.name || "").toLowerCase().includes("booking")
            ) && (
              <button
                type="button"
                className="btn btn-success d-flex align-items-center gap-1 shadow-sm"
                onClick={handleOpenConvertDeal}
                title="Convert this Quotation to Booking Done"
              >
                <i className="bi bi-trophy-fill me-1"></i>
                <span>Convert Booking</span>
              </button>
            )}

            <button type="button" className="btn btn-outline-custom" onClick={handlePrint}>
              <i className="bi bi-printer-fill me-1"></i>
              <span>Print</span>
            </button>

            <button
              type="button"
              className="btn btn-outline-danger d-flex align-items-center gap-1"
              onClick={handleDelete}
              title="Delete Quotation"
            >
              <i className="bi bi-trash3-fill"></i>
              <span>Delete</span>
            </button>

            <button
              type="button"
              className="btn btn-primary d-flex align-items-center gap-2 shadow-sm"
              onClick={handleDirectSendQuotationEmail}
              disabled={isSendingEmail}
            >
              {isSendingEmail ? (
                <>
                  <span className="spinner-border spinner-border-sm" role="status"></span>
                  <span>Sending Quotation PDF...</span>
                </>
              ) : (
                <>
                  <i className="bi bi-send-fill"></i>
                  <span>Send Quotation Email</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* ===================================================================
            OFFICIAL DEALERSHIP QUOTATION GRID SHEET (EXACT SS 2 MATCH)
            =================================================================== */}
        <div className="card shadow-sm border-0 mx-auto" style={{ maxWidth: "850px" }}>
          <div
            className="card-body p-4 bg-white text-dark rounded-3 position-relative overflow-hidden"
            id="printableQuoteCard"
            style={{ minHeight: "680px" }}
          >
            {/* Background Logo Watermark (SS 1 DA emblem spanning table + delivery notice) */}
            <img
              src="/image/da-mark.png"
              alt=""
              aria-hidden="true"
              style={{
                position: "absolute",
                top: "43%",
                left: "50%",
                transform: "translate(-50%, -50%)",
                width: "520px",
                maxWidth: "84%",
                opacity: 0.14,
                mixBlendMode: "multiply",
                pointerEvents: "none",
                userSelect: "none",
                zIndex: 2,
              }}
            />

            <div style={{ position: "relative", zIndex: 1 }}>
              {/* Official Letterhead Header (SS 1 Top Format) */}
              <div
                className="mb-3 pb-2 quotation-print-header"
                style={{ borderBottom: "1.5px solid #475569" }}
              >
                <div className="d-flex align-items-center justify-content-between gap-3">
                  {/* Left: DA Emblem */}
                  <div className="d-flex align-items-center" style={{ width: "34%" }}>
                    <img
                      src="/image/da-mark.png"
                      alt="Defence Autolink Logo"
                      style={{ height: "86px", width: "auto", maxWidth: "100%", objectFit: "contain" }}
                    />
                  </div>

                  {/* Right: Wordmark */}
                  <div className="text-end" style={{ width: "66%" }}>
                    <div className="d-flex flex-column align-items-end">
                      <img
                        src="/image/da-wordmark.png"
                        alt="Defence Autolink - CSD Multi Brand Car Dealer"
                        style={{ height: "78px", width: "auto", maxWidth: "100%", objectFit: "contain" }}
                      />
                    </div>
                  </div>
                </div>

                {/* Head Office & E-mail centered */}
                <div
                  className="text-center mt-2 quotation-print-office"
                  style={{ fontSize: "0.78rem", color: "#0f172a", lineHeight: "1.45" }}
                >
                  <div>
                    <strong>Head Office :</strong> D/601, 6th Floor, SG Business Hub, Nr. Gota Flyover, S. G. Highway, Gota, Ahmedabad-380060.
                  </div>
                  <div>
                    <strong>E-mail :</strong> defenceautolink@gmail.com
                  </div>
                </div>
              </div>

              {/* Client + Mobile (Left), QUOTATION Badge (Center) & Date (Right) */}
              <div className="d-flex align-items-start justify-content-between mb-3 mt-3 gap-2 quotation-print-meta">
                <div className="fw-bold text-start" style={{ width: "38%", fontSize: "0.86rem", color: "#0f172a", lineHeight: "1.45" }}>
                  {clientName && (
                    <div>
                      CLIENT: <span className="text-primary text-uppercase">{clientName.toUpperCase()}</span>
                    </div>
                  )}
                  {clientPhone && (
                    <div className="text-dark fw-semibold">
                      MOBILE: <span className="font-monospace">{clientPhone}</span>
                    </div>
                  )}
                </div>

                <div className="text-center" style={{ width: "24%" }}>
                  <span
                    className="px-4 py-1 d-inline-block"
                    style={{
                      border: "2px solid #0f172a",
                      color: "#b91c1c",
                      fontWeight: 700,
                      fontSize: "0.95rem",
                      letterSpacing: "1px",
                    }}
                  >
                    QUOTATION
                  </span>
                </div>

                <div className="fw-bold text-end" style={{ width: "38%", fontSize: "0.92rem", color: "#0f172a" }}>
                  DATE : {displayDate}
                </div>
              </div>

            {/* Dealership Spreadsheet Grid Table */}
            <div className="table-responsive">
              <table
                className="table mb-0 quotation-grid-table"
                style={{
                  "--bs-table-bg": "transparent",
                  "--bs-table-accent-bg": "transparent",
                  backgroundColor: "transparent",
                  border: "2px solid #334155",
                  fontSize: "0.86rem",
                  fontWeight: 600,
                }}
              >
                <thead>
                  <tr style={{ background: "rgba(148, 163, 184, 0.9)", color: "#0f172a" }}>
                    <th
                      style={{
                        width: "55%",
                        border: "1px solid #334155",
                        padding: "10px 12px",
                        fontWeight: "800",
                        textTransform: "uppercase",
                        backgroundColor: "rgba(148, 163, 184, 0.9)",
                      }}
                    >
                      CAR: {carName}
                    </th>
                    <th
                      style={{
                        width: "45%",
                        border: "1px solid #334155",
                        padding: "10px 12px",
                        textAlign: "center",
                        fontWeight: "800",
                        textTransform: "uppercase",
                        backgroundColor: "rgba(148, 163, 184, 0.9)",
                      }}
                    >
                      MODEL: {modelSpec}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {/* CSD PRICE */}
                  <tr>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px" }}>CSD PRICE</td>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px", textAlign: "center", fontWeight: "700" }}>
                      {csdPrice}
                    </td>
                  </tr>

                  {/* SELECTED RTO / CRTM ROW */}
                  {rtoRows.map((row) => (
                    <tr key={row.label}>
                      <td style={{ border: "1px solid #334155", padding: "8px 12px" }}>{row.label}</td>
                      <td style={{ border: "1px solid #334155", padding: "8px 12px", textAlign: "center" }}>
                        {row.value}
                      </td>
                    </tr>
                  ))}

                  {/* INSURANCE */}
                  <tr>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px" }}>INSURANCE</td>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px", textAlign: "center" }}>
                      {insurance}
                    </td>
                  </tr>

                  {/* ACCESSORIES */}
                  <tr>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px" }}>ACCESSORIES</td>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px", textAlign: "center", fontWeight: "700" }}>
                      {accessories}
                    </td>
                  </tr>

                  {/* AMC */}
                  <tr>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px" }}>AMC</td>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px", textAlign: "center" }}>
                      {amc}
                    </td>
                  </tr>

                  {/* MS REWARDS */}
                  <tr>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px" }}>MS REWARDS</td>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px", textAlign: "center" }}>
                      {msReward}
                    </td>
                  </tr>

                  {/* SERVICE CHARGE */}
                  <tr>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px" }}>SERVICE CHARGE</td>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px", textAlign: "center" }}>
                      {serviceCharge}
                    </td>
                  </tr>

                  {/* MODEL DIFFERENCE */}
                  <tr>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px" }}>MODEL DIFFERENCE</td>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px", textAlign: "center" }}>
                      {modelDifference}
                    </td>
                  </tr>

                  {/* TRANSPORTATION */}
                  <tr>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px" }}>TRANSPORTATION</td>
                    <td style={{ border: "1px solid #334155", padding: "8px 12px", textAlign: "center" }}>
                      {transportation}
                    </td>
                  </tr>

                  {/* ON ROAD TOTAL */}
                  <tr style={{ background: "rgba(254, 243, 199, 0.78)" }}>
                    <td style={{ border: "1px solid #334155", padding: "10px 12px", fontWeight: "800", color: "#92400e", backgroundColor: "rgba(254, 243, 199, 0.78)" }}>
                      ON ROAD
                    </td>
                    <td style={{ border: "1px solid #334155", padding: "10px 12px", textAlign: "center", fontWeight: "800", color: "#b91c1c", fontSize: "1.05rem", backgroundColor: "rgba(254, 243, 199, 0.78)" }}>
                      ₹ {grandTotal.toLocaleString("en-IN")}/-
                    </td>
                  </tr>

                  {/* Price applicable at delivery highlight row */}
                  <tr style={{ background: "rgba(255, 247, 237, 0.78)" }}>
                    <td
                      colSpan={2}
                      style={{
                        border: "1px solid #334155",
                        padding: "7px 12px",
                        textAlign: "center",
                        fontWeight: "800",
                        color: "#b91c1c",
                        fontSize: "0.95rem",
                        letterSpacing: "0.3px",
                        backgroundColor: "rgba(255, 247, 237, 0.78)",
                      }}
                    >
                      <div>Price applicable at the time of delivery</div>
                      <div style={{ fontSize: "0.86rem", fontWeight: "700", color: "#991b1b", marginTop: "3px" }}>
                        Note : This Quotation is not valid for Bank Loan Purpose
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Terms & Conditions */}
            <div className="mt-3 p-3 border rounded-2 quotation-print-terms" style={{ backgroundColor: "transparent", fontSize: "0.76rem", lineHeight: "1.5" }}>
              <div className="fw-bold text-dark mb-1" style={{ fontSize: "0.82rem" }}>Terms &amp; Conditions:</div>
              <ol className="mb-0 ps-3 text-dark">
                <li>Insurance &amp; Registration charge may change at the time of delivery in case price change of car.</li>
                <li>Bank loan Quotation and Availability Certificate only issue after booking of car.</li>
                <li>Manufacturer reserves right to change model, colour, cosmetic parts w/o any prior notice.</li>
                <li>No interest will be paid on the deposit amount.</li>
                <li>Price will be applicable at the time of delivery.</li>
                <li>Subject to Ahmedabad Jurisdiction only.</li>
                <li className="fw-semibold" style={{ color: "#dc2626" }}>Municipal tax will be extra if applicable in your city.</li>
              </ol>
            </div>

            {/* Dealership Executive & Signature Footer */}
            <div className="mt-4 pt-3 border-top d-flex justify-content-between align-items-end quotation-print-exec" style={{ fontSize: "0.8rem" }}>
              <div>
                <div className="fw-bold text-dark">
                  Executive: <span className="text-primary">{executiveName}</span>
                </div>
                <div className="text-muted">Contact: +91 {executivePhone}</div>
              </div>

              <div className="text-end">
                <div className="fw-bold text-dark">For DEFENCE AUTOLINK</div>
                <div className="text-muted" style={{ fontSize: "0.72rem" }}>
                  This document does not require a physical signature.
                </div>
              </div>
            </div>

            {/* Official Letterhead Branches & Social Footer (SS 1 Bottom Format) */}
            <div
              className="mt-3 pt-2 text-center quotation-print-branches"
              style={{
                borderTop: "1.5px solid #475569",
                fontSize: "0.76rem",
                lineHeight: "1.55",
                color: "#0f172a",
              }}
            >
              <div className="fw-bold" style={{ color: "#991b1b" }}>
                : Branches :
              </div>
              <div className="fw-semibold" style={{ letterSpacing: "0.3px" }}>
                AHMEDABAD | GANDHINAGAR | DHRANGADHRA | VADODARA | BHAVNAGAR
              </div>
              <div className="d-flex justify-content-center align-items-center gap-3 mt-1 flex-wrap fw-semibold">
                <a
                  href="https://www.defenceautolink.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="d-inline-flex align-items-center gap-1 text-decoration-none text-dark"
                >
                  <i className="bi bi-globe text-info"></i>
                  <span>Website : www.defenceautolink.com</span>
                </a>
                <a
                  href="https://instagram.com/defenceautolink"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="d-inline-flex align-items-center gap-1 text-decoration-none text-dark"
                >
                  <i className="bi bi-instagram text-danger"></i>
                  <span>defenceautolink</span>
                </a>
              </div>
            </div>
            </div>
          </div>
        </div>
      </div>

      {/* Convert to Deal Modal */}
      {showConvertDealModal && dealConvertLead && (
        <ConvertDealModal
          isOpen={showConvertDealModal}
          lead={dealConvertLead}
          onClose={() => {
            setShowConvertDealModal(false);
            setDealConvertLead(null);
          }}
          onSuccess={() => {
            fetchQuotation();
          }}
          showToast={showToast}
        />
      )}
    </AdminLayout>
  );
}
