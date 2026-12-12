"use client";

import React, { useState } from "react";
import Link from "next/link";
import "@/app/visitor.css";
import VisitorNavbar from "@/components/visitornavbar";
import FooterSection from "@/components/home/FooterSection";
import FindCarModal from "@/components/FindCarModal";

export default function PrivacyPolicyPage() {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <div className="visitor-page crm-dynamic-page">
      <VisitorNavbar onOpenSearch={() => setIsModalOpen(true)} />

      <main style={{ minHeight: "65vh" }}>
        {/* Banner */}
        <section className="blogs-banner" style={{ padding: "60px 0" }}>
          <div className="container">
            <h1 className="blogs-banner-title" style={{ fontSize: "2.2rem" }}>
              Privacy Policy
            </h1>
            <nav className="blogs-breadcrumb" aria-label="breadcrumb">
              <Link href="/">Home</Link>
              <span>-</span>
              <span>Privacy Policy</span>
            </nav>
          </div>
        </section>

        {/* Privacy Policy Content */}
        <section className="py-5 bg-white">
          <div className="container" style={{ maxWidth: "900px" }}>
            <article className="crm-page-article" style={{ fontSize: "15.5px", color: "#2d3748", lineHeight: "1.8" }}>
              <p className="text-muted small mb-4">
                Last Updated: December 2026 &bull; Defence Autolink
              </p>

              <p className="mb-4">
                At <strong>Defence Autolink</strong> (accessible at{" "}
                <a href="https://www.defenceautolink.com" target="_blank" rel="noopener noreferrer">
                  www.defenceautolink.com
                </a>
                ), protecting the privacy and personal information of our defence personnel,
                customers, and website visitors is one of our top priorities. This Privacy Policy
                explains what information we collect, how we use it, and how we safeguard it.
              </p>

              <h4 className="fw-bold text-dark mt-4 mb-2">1. Information We Collect</h4>
              <p className="mb-2">
                When you browse our website, submit a vehicle inquiry, request a CSD quotation,
                or contact our team, we may collect:
              </p>
              <ul className="mb-4 ps-4">
                <li>Contact details such as your full name, mobile number, email address, and city/state.</li>
                <li>Posting location and defence/service category details when voluntarily provided for CSD eligibility assistance.</li>
                <li>Vehicle preferences, selected brand/model/variant, budget range, and quotation inquiries.</li>
                <li>Booking, payment receipt, delivery, and vehicle insurance details when you proceed with a vehicle deal.</li>
              </ul>

              <h4 className="fw-bold text-dark mt-4 mb-2">2. How We Use Your Information</h4>
              <p className="mb-2">We use the collected information strictly for legitimate dealership and customer service purposes:</p>
              <ul className="mb-4 ps-4">
                <li>Preparing accurate CSD/AFD vehicle price quotations and on-road cost estimates.</li>
                <li>Coordinating vehicle bookings, loan/finance documentation, RTO registration, and delivery schedules.</li>
                <li>Managing vehicle insurance policies and sending timely renewal reminders.</li>
                <li>Responding to your inquiries, feedback, and customer support requests.</li>
              </ul>

              <h4 className="fw-bold text-dark mt-4 mb-2">3. Data Sharing &amp; Confidentiality</h4>
              <p className="mb-4">
                We do <strong>not</strong> sell, rent, or trade your personal information to third parties.
                Your details are shared only with authorized dealership staff, partner banks/financers,
                RTO authorities, or insurance providers solely to process your vehicle purchase,
                documentation, and policy issuance as requested by you.
              </p>

              <h4 className="fw-bold text-dark mt-4 mb-2">4. Data Security</h4>
              <p className="mb-4">
                We maintain appropriate technical and organizational safeguards—including role-based
                access control, encrypted HTTPS transport, and authenticated CRM sessions—to protect
                your records from unauthorized access, alteration, or disclosure.
              </p>

              <h4 className="fw-bold text-dark mt-4 mb-2">5. Cookies &amp; Session Storage</h4>
              <p className="mb-4">
                Our website uses essential cookies and browser storage to remember your preferences
                and keep browsing fast and reliable. You can manage or disable cookies anytime from
                your browser settings.
              </p>

              <h4 className="fw-bold text-dark mt-4 mb-2">6. Your Rights &amp; Contact Us</h4>
              <p className="mb-2">
                You may request access to, correction of, or deletion of your personal inquiry records
                at any time. If you have any questions about this Privacy Policy, please reach out to us:
              </p>
              <div className="p-3 rounded-3 border bg-light mt-3">
                <div><strong>Defence Autolink</strong></div>
                <div>
                  Email:{" "}
                  <a href="mailto:defenceautolink@gmail.com">defenceautolink@gmail.com</a>
                </div>
                <div>
                  Website:{" "}
                  <a href="https://www.defenceautolink.com" target="_blank" rel="noopener noreferrer">
                    www.defenceautolink.com
                  </a>
                </div>
                <div>Service Locations: Ahmedabad, Gandhinagar, Dhrangadhra, Vadodara, Bhavnagar</div>
              </div>
            </article>
          </div>
        </section>
      </main>

      <FooterSection />
      <FindCarModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </div>
  );
}
