"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import axios from "axios";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";

// 5 Dedicated Role Dashboards
import SuperAdminDashboard from "./components/SuperAdminDashboard";
import SalesManagerDashboard from "./components/SalesManagerDashboard";
import SalesExecutiveDashboard from "./components/SalesExecutiveDashboard";
import ReceptionistDashboard from "./components/ReceptionistDashboard";
import AccountantDashboard from "./components/AccountantDashboard";
import CustomLoader from "@/components/common/CustomLoader";

export default function DashboardPage() {
  const { showToast } = useToast();
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedRole, setSelectedRole] = useState("Super Admin");
  const [showAddLeadModal, setShowAddLeadModal] = useState(false);
  const [isSubmittingLead, setIsSubmittingLead] = useState(false);

  // New Lead Form state
  const [newLead, setNewLead] = useState({
    name: "",
    phone: "",
    brand: "Maruti Suzuki",
    model: "Grand Vitara",
    budget: "₹20 - 25 Lakhs",
    priority: "Hot",
    source: "Website",
  });

  // Load current user and set default role
  useEffect(() => {
    if (typeof window !== "undefined") {
      const userStr = localStorage.getItem("user");
      if (userStr) {
        try {
          const user = JSON.parse(userStr);
          setCurrentUser(user);
          if (user?.role) {
            const roleName = typeof user.role === "object" ? (user.role.title || user.role.name) : user.role;
            if (roleName) {
              setSelectedRole(roleName);
            }
          }
        } catch (e) {
          console.error(e);
        }
      }
    }
  }, []);

  const handleRoleChange = (role) => {
    setSelectedRole(role);
    showToast(`Switched view to "${role}" Dashboard`, "info");
  };

  const handleAddLeadSubmit = async (e) => {
    e.preventDefault();
    const cleanPhone = newLead.phone ? newLead.phone.trim().replace(/\D/g, "") : "";
    if (!cleanPhone || cleanPhone.length !== 10 || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      showToast("Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.", "error");
      return;
    }

    setIsSubmittingLead(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") || localStorage.getItem("auth_token") : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      await axios.post(
        `${API_URL}/leads`,
        {
          name: newLead.name,
          phone: cleanPhone,
          brand_name: newLead.brand,
          model_variant: newLead.model,
          source_name: newLead.source,
          priority: newLead.priority,
          purchase_timeline: newLead.budget,
          status_name: "Follow-up",
        },
        { headers }
      );

      showToast(
        `New Lead created for ${newLead.name} (${newLead.brand} ${newLead.model}) successfully!`,
        "success"
      );
      setShowAddLeadModal(false);
      setNewLead({
        name: "",
        phone: "",
        brand: "Maruti Suzuki",
        model: "Grand Vitara",
        budget: "₹20 - 25 Lakhs",
        priority: "Hot",
        source: "Website",
      });
      window.dispatchEvent(new Event("csd_approvals_updated"));
    } catch (err) {
      console.error("Create lead error:", err);
      const errMsg =
        err.response?.data?.message ||
        (err.response?.data?.errors ? Object.values(err.response.data.errors).flat().join(", ") : null) ||
        "Failed to create lead. Please check the details and try again.";
      showToast(errMsg, "error");
    } finally {
      setIsSubmittingLead(false);
    }
  };

  const getDashboardTitle = () => {
    switch (selectedRole) {
      case "Sales Manager":
        return "Sales Manager & Team Leadership Dashboard";
      case "Sales Executive":
        return "Sales Executive Conversion & Call Desk";
      case "Backoffice":
      case "Receptionist":
        return "Backoffice Desk & Visitor Operations";
      case "Accountant":
        return "Finance, Invoicing & Loan Sanctions Dashboard";
      case "Super Admin":
      default:
        return "Dealership Super Admin Executive Dashboard";
    }
  };

  const getDashboardSubtitle = () => {
    switch (selectedRole) {
      case "Sales Manager":
        return "Team quota achievement, lead re-allocation queue & quotation discount approvals";
      case "Sales Executive":
        return "Personal assigned inquiries, today's priority call queue & test drive bookings";
      case "Backoffice":
      case "Receptionist":
        return "Live showroom walk-ins, customer token management & executive availability matrix";
      case "Accountant":
        return "Payment receipt clearances, bank loan disbursements & commercial quotation audits";
      case "Super Admin":
      default:
        return "Global dealership performance, multi-brand fleet volume & system master controls";
    }
  };

  return (
    <AdminLayout>
      <div className="page-body">
        {/* Page Breadcrumbs & Header Actions */}
        {selectedRole !== "Accountant" && selectedRole !== "Sales Executive" && selectedRole !== "Super Admin" && selectedRole !== "Receptionist" && selectedRole !== "Backoffice" && selectedRole !== "Sales Manager" && (
          <div className="page-header-wrapper">
            <div>
              <ul className="breadcrumb-custom">
                <li className="breadcrumb-item">
                  <Link href="/admin/dashboard">Home</Link>
                </li>
                <li className="breadcrumb-item active">Role-Wise Dashboard</li>
              </ul>
              <h1 className="page-title mt-1">{getDashboardTitle()}</h1>
              <p className="text-muted small mb-0 mt-1">{getDashboardSubtitle()}</p>
            </div>

            <div className="page-header-actions d-flex align-items-center gap-2">
              <button
                className="btn btn-outline-custom"
                onClick={() => showToast(`Exporting ${selectedRole} dashboard summary as CSV...`, "info")}
              >
                <i className="bi bi-file-earmark-arrow-down"></i>
                <span>Export CSV</span>
              </button>
              <button className="btn btn-primary" onClick={() => setShowAddLeadModal(true)}>
                <i className="bi bi-plus-circle"></i>
                <span>Add New Lead</span>
              </button>
            </div>
          </div>
        )}



        {/* Dynamic Role Dashboard Rendering */}
        {selectedRole === "Super Admin" && <SuperAdminDashboard onAddLead={() => setShowAddLeadModal(true)} />}
        {selectedRole === "Sales Manager" && <SalesManagerDashboard />}
        {selectedRole === "Sales Executive" && <SalesExecutiveDashboard />}
        {(selectedRole === "Receptionist" || selectedRole === "Backoffice") && <ReceptionistDashboard />}
        {selectedRole === "Accountant" && <AccountantDashboard />}

        {/* Quick Add Lead Modal */}
        {showAddLeadModal && (
          <div className="modal-backdrop-custom">
            <div className="modal-dialog-custom modal-lg" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header-custom">
                <h5 className="modal-title-custom text-white mb-0 fs-5 fw-bold ui-label-color">
                  <i className="bi bi-person-plus-fill text-primary"></i> Add New Lead & Inquiry
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowAddLeadModal(false)}
                ></button>
              </div>

              <form onSubmit={handleAddLeadSubmit}>
                <div className="modal-body-custom">
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label fw-semibold small">Customer Full Name *</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Vikram Sharma"
                        required
                        value={newLead.name}
                        onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label fw-semibold small">Phone Number *</label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        pattern="[6-9][0-9]{9}"
                        maxLength={10}
                        className="form-control"
                        placeholder="e.g. 9876543210"
                        required
                        value={newLead.phone}
                        onChange={(e) => {
                          const onlyNums = e.target.value.replace(/\D/g, "").slice(0, 10);
                          setNewLead({ ...newLead, phone: onlyNums });
                        }}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label fw-semibold small">Brand</label>
                      <select
                        className="form-select"
                        value={newLead.brand}
                        onChange={(e) => setNewLead({ ...newLead, brand: e.target.value })}
                      >
                        <option value="Maruti Suzuki">Maruti Suzuki</option>
                        <option value="Tata Motors">Tata Motors</option>
                        <option value="Mahindra">Mahindra</option>
                        <option value="Hyundai">Hyundai</option>
                        <option value="Toyota">Toyota</option>
                        <option value="Royal Enfield">Royal Enfield</option>
                        <option value="Honda">Honda</option>
                        <option value="TVS">TVS</option>
                      </select>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label fw-semibold small">Model & Variant</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Grand Vitara Alpha Hybrid"
                        value={newLead.model}
                        onChange={(e) => setNewLead({ ...newLead, model: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label fw-semibold small">Estimated Budget</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="₹20 - 25 Lakhs"
                        value={newLead.budget}
                        onChange={(e) => setNewLead({ ...newLead, budget: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <label className="form-label fw-semibold small">Lead Source</label>
                      <select
                        className="form-select"
                        value={newLead.source}
                        onChange={(e) => setNewLead({ ...newLead, source: e.target.value })}
                      >
                        <option value="Website">Website Inquiry</option>
                        <option value="Walk-in">Showroom Walk-in</option>
                        <option value="Meta Ads">Facebook / Instagram Ads</option>
                        <option value="Google Ads">Google Ads</option>
                        <option value="Referral">Customer Referral</option>
                        <option value="CarDekho">CarDekho / CarWale</option>
                      </select>
                    </div>

                    <div className="col-12">
                      <label className="form-label fw-semibold small">Priority Level</label>
                      <div className="d-flex gap-4">
                        {["Hot", "Warm", "Cold"].map((p) => (
                          <div className="form-check" key={p}>
                            <input
                              className="form-check-input"
                              type="radio"
                              name="leadPriority"
                              id={`dash-p-${p}`}
                              checked={newLead.priority === p}
                              onChange={() => setNewLead({ ...newLead, priority: p })}
                            />
                            <label className="form-check-label small" htmlFor={`dash-p-${p}`}>
                              {p === "Hot" && <i className="bi bi-fire text-danger me-1"></i>}
                              {p === "Warm" && <i className="bi bi-sun-fill text-warning me-1"></i>}
                              {p === "Cold" && <i className="bi bi-snow text-info me-1"></i>}
                              {p} Priority
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="modal-footer-custom">
                  <button
                    type="button"
                    className="btn btn-outline-custom"
                    onClick={() => setShowAddLeadModal(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={isSubmittingLead}>
                    {isSubmittingLead ? (
                      <>
                        <CustomLoader variant="inline" className="me-1" />
                        Creating Lead...
                      </>
                    ) : (
                      <>
                        <i className="bi bi-check-circle me-1"></i> Create Lead
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
