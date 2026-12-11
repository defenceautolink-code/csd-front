"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import axios from "axios";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import { hasPermission, normalizeRole } from "@/utils/auth";
import Pagination from "@/components/common/Pagination";
import { extractApiErrorMessage } from "@/utils/followUpOptions";

export default function VariantPage() {
  const { showToast } = useToast();
  const [currentUser, setCurrentUser] = useState(null);
  useEffect(() => {
    const user = localStorage.getItem("user");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user) setCurrentUser(JSON.parse(user));
  }, []);
  const can = (permission) => hasPermission(permission, currentUser);

  // API Base URL
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

  // 1. Component States
  const [variants, setVariants] = useState([]);
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);
  const [serverPagination, setServerPagination] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [modelFilter, setModelFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  // Dedicated Variant Stats State from Backend API
  const [variantStats, setVariantStats] = useState({
    total_variants: 0,
    active_trims: 0,
    mapped_models: 0,
    inactive_trims: 0,
  });

  const fetchVariantStats = async () => {
    try {
      const res = await axios.get(`${API_URL}/variants/stats`);
      if (res.data && res.data.status && res.data.data) {
        setVariantStats(res.data.data);
      }
    } catch (e) {
      console.log("Error fetching variant stats:", e);
    }
  };

  // Modal States
  const [showAddModal, setShowAddModal] = useState(false);
  const [editVariant, setEditVariant] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State for Adding Variant 
  const [formData, setFormData] = useState({
    brand_id: "",
    model_id: "",
    name: "",
    price: "",
    status: "Active",
  });

  // 2. Fetch all variants from Laravel backend
  const fetchVariants = async () => {
    setIsLoading(true);
    fetchVariantStats();
    try {
      const params = {
        page: currentPage,
        per_page: perPage,
      };
      if (searchTerm) params.search = searchTerm;
      if (brandFilter) params.brand_id = brandFilter;
      if (modelFilter) params.model_id = modelFilter;

      const response = await axios.get(`${API_URL}/variants`, { params });
      if (response.data && response.data.status) {
        setVariants(response.data.data || []);
        if (response.data.pagination) {
          setServerPagination(response.data.pagination);
        } else if (response.data.meta) {
          setServerPagination(response.data.meta);
        } else {
          setServerPagination(null);
        }
      }
    } catch (error) {
      console.log("Error fetching variants:", error);
      showToast("Unable to fetch vehicle variants from API.", "error");
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch Brands for dropdowns
  const fetchBrands = async () => {
    try {
      const response = await axios.get(`${API_URL}/brands?all=1`);
      if (response.data && response.data.status) {
        setBrands(response.data.data);
      }
    } catch (error) {
      console.log("Error fetching brands:", error);
    }
  };

  // Fetch Models for dropdowns
  const fetchModels = async () => {
    try {
      const response = await axios.get(`${API_URL}/models?all=1`);
      if (response.data && response.data.status) {
        setModels(response.data.data);
      }
    } catch (error) {
      console.log("Error fetching models:", error);
    }
  };

  // Run on page load and param change
  useEffect(() => {
    fetchVariants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, perPage, searchTerm, brandFilter, modelFilter]);

  useEffect(() => {
    fetchBrands();
    fetchModels();
  }, []);

  // Filter models based on selected brand for Add Form
  const availableModelsForAdd = formData.brand_id
    ? models.filter((m) => String(m.brand_id) === String(formData.brand_id))
    : models;

  // Filter models based on selected brand for Edit Form
  const availableModelsForEdit = editVariant?.brand_id
    ? models.filter((m) => String(m.brand_id) === String(editVariant.brand_id))
    : models;

  // 3. Create (Store) Variant
  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!formData.brand_id) {
      showToast("Please select a brand.", "error");
      return;
    }
    if (!formData.model_id) {
      showToast("Please select a model.", "error");
      return;
    }
    if (!formData.name.trim()) {
      showToast("Please enter a variant name.", "error");
      return;
    }
    if (!formData.price || isNaN(formData.price)) {
      showToast("Please enter a valid price.", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await axios.post(`${API_URL}/variants`, {
        brand_id: formData.brand_id,
        model_id: formData.model_id,
        name: formData.name.trim(),
        price: parseFloat(formData.price),
        status: formData.status,
      });

      if (response.data && response.data.status) {
        showToast(response.data.message || "Vehicle variant created successfully!", "success");
        setFormData({
          brand_id: "",
          model_id: "",
          name: "",
          price: "",
          status: "Active",
        });
        setShowAddModal(false);
        fetchVariants(); // Refresh list
      } else {
        showToast(response.data?.message || "Failed to create variant.", "error");
      }
    } catch (error) {
      console.log("Create Error:", error);
      showToast(extractApiErrorMessage(error, "Failed to create variant."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 4. Update (Edit) Variant
  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editVariant.brand_id) {
      showToast("Please select a brand.", "error");
      return;
    }
    if (!editVariant.model_id) {
      showToast("Please select a model.", "error");
      return;
    }
    if (!editVariant.name.trim()) {
      showToast("Please enter a variant name.", "error");
      return;
    }
    if (!editVariant.price || isNaN(editVariant.price)) {
      showToast("Please enter a valid price.", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await axios.put(`${API_URL}/variants/${editVariant.id}`, {
        brand_id: editVariant.brand_id,
        model_id: editVariant.model_id,
        name: editVariant.name.trim(),
        price: parseFloat(editVariant.price),
        status: editVariant.status,
      });

      if (response.data && response.data.status) {
        showToast(response.data.message || "Vehicle variant updated successfully!", "success");
        setEditVariant(null);
        fetchVariants(); // Refresh list
      } else {
        showToast(response.data?.message || "Failed to update variant.", "error");
      }
    } catch (error) {
      console.log("Update Error:", error);
      showToast(extractApiErrorMessage(error, "Failed to update variant."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 5. Delete Variant
  const handleDeleteSubmit = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      const response = await axios.delete(`${API_URL}/variants/${deleteTarget.id}`);
      if (response.data && response.data.status) {
        showToast(response.data.message || "Vehicle variant deleted successfully!", "success");
        setDeleteTarget(null);
        setDeleteError(null);
        fetchVariants(); // Refresh list
      } else {
        const msg = response.data?.message || "Failed to delete variant.";
        setDeleteError(msg);
        showToast(msg, "error");
      }
    } catch (error) {
      console.log("Delete Error:", error);
      const msg = extractApiErrorMessage(error, "Failed to delete variant.");
      setDeleteError(msg);
      showToast(msg, "error");
      if (typeof window !== "undefined") {
        window.alert(msg);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  // Handle server-side vs client-side pagination fallback
  const isServerPaginated = Boolean(serverPagination);

  // Filter list by search, brand, and model (fallback when backend returns full list)
  const filteredVariants = isServerPaginated
    ? variants
    : variants.filter((item) => {
      const matchesSearch =
        item.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.model?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.brand?.name?.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesBrand = !brandFilter || String(item.brand_id) === String(brandFilter);
      const matchesModel = !modelFilter || String(item.model_id) === String(modelFilter);
      return matchesSearch && matchesBrand && matchesModel;
    });

  const totalVariants = isServerPaginated
    ? (serverPagination.total ?? variants.length)
    : filteredVariants.length;

  const lastPage = isServerPaginated
    ? (serverPagination.last_page ?? Math.max(1, Math.ceil(totalVariants / perPage)))
    : Math.max(1, Math.ceil(totalVariants / perPage));

  const paginatedVariants = isServerPaginated
    ? variants
    : filteredVariants.slice(
      (currentPage - 1) * perPage,
      currentPage * perPage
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
              <li className="breadcrumb-item">
                <a href="#">Master Data</a>
              </li>
              <li className="breadcrumb-item active">Variants</li>
            </ul>
            <h1 className="page-title mt-1">Vehicle Variant Master</h1>
          </div>

          <div className="page-header-actions d-flex align-items-center gap-2">
            {["super_admin", "admin"].includes(normalizeRole(currentUser?.role)) && can("variant.export") && <button
              className="btn btn-outline-custom"
              onClick={() => showToast("Exporting variant price master as CSV...", "info")}
            >
              <i className="bi bi-file-earmark-arrow-down"></i>
              <span>Export CSV</span>
            </button>}
            {can("variant.create") && <button
              className="btn btn-primary"
              onClick={() => {
                const defaultBrandId = brands[0]?.id || "";
                const defaultModels = models.filter((m) => String(m.brand_id) === String(defaultBrandId));
                setFormData({
                  brand_id: defaultBrandId,
                  model_id: defaultModels[0]?.id || "",
                  name: "",
                  price: "",
                  status: "Active",
                });
                setShowAddModal(true);
              }}
            >
              <i className="bi bi-plus-circle"></i>
              <span>Add Vehicle Variant</span>
            </button>}
          </div>
        </div>

        {/* KPI Stat Cards */}
        <div className="row g-3 mb-4">
          <div className="col-md-4 col-sm-6">
            <div className="card stat-card">
              <div className="stat-card-header">
                <span className="stat-card-title">Total Variants</span>
                <div className="stat-icon-box primary">
                  <i className="bi bi-tag-fill"></i>
                </div>
              </div>
              <div className="stat-card-value">
                {variantStats.total_variants || totalVariants} Variants
              </div>
              <span className="text-primary small fw-semibold">Live Database Records</span>
            </div>
          </div>
        </div>

        {/* Variants Table Card */}
        <div className="card">
          <div className="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div className="d-flex align-items-center gap-2">
              <h5 className="card-title mb-0">Vehicle Variants Directory</h5>
              <span className="badge bg-primary-subtle text-primary rounded-pill px-2">
                {filteredVariants.length} Variants
              </span>
            </div>
            <div className="d-flex flex-wrap gap-2" style={{ maxWidth: "550px" }}>
              <select
                className="form-select form-select-sm"
                value={brandFilter}
                onChange={(e) => {
                  setBrandFilter(e.target.value);
                  setModelFilter(""); // reset model filter on brand change
                }}
                style={{ width: "160px" }}
              >
                <option value="">All Brands</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <select
                className="form-select form-select-sm"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                style={{ width: "160px" }}
              >
                <option value="">All Models</option>
                {(brandFilter
                  ? models.filter((m) => String(m.brand_id) === String(brandFilter))
                  : models
                ).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>

              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="Search variant..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ width: "180px" }}
              />
            </div>
          </div>

          <div className="table-responsive">
            <table className="table table-custom">
              <thead>
                <tr>
                  <th style={{ width: "60px" }}>No</th>
                  <th style={{ width: "90px" }} className="text-center">Actions</th>
                  <th>Variant Name</th>
                  <th>Model</th>
                  <th>Brand</th>
                  <th>Ex-Showroom Price</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan="7" className="text-center py-4 text-muted">
                      <div className="spinner-border spinner-border-sm me-2" role="status"></div>
                      Loading vehicle variants from API...
                    </td>
                  </tr>
                ) : filteredVariants.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="text-center py-4 text-muted">
                      No variants found. Click <strong>Add Vehicle Variant</strong> to create one.
                    </td>
                  </tr>
                ) : (
                  paginatedVariants.map((item, index) => (
                    <tr key={item.id}>
                      <td>
                        <span className="text-muted small">{(currentPage - 1) * perPage + index + 1}</span>
                      </td>
                      <td className="text-center">
                        <div className="table-actions justify-content-center">
                          {can("variant.edit") && <button
                            className="btn-action btn-edit"
                            title="Edit Variant"
                            onClick={() =>
                              setEditVariant({
                                id: item.id,
                                brand_id: item.brand_id,
                                model_id: item.model_id,
                                name: item.name,
                                price: item.price,
                                status: item.status || "Active",
                              })
                            }
                          >
                            <i className="bi bi-pencil"></i>
                          </button>}
                          {can("variant.delete") && <button
                            className="btn-action btn-delete"
                            title="Delete Variant"
                            onClick={() => { setDeleteTarget(item); setDeleteError(null); }}
                          >
                            <i className="bi bi-trash"></i>
                          </button>}
                        </div>
                      </td>
                      <td>
                        <h6 className="mb-0 text-dark fw-bold">{item.name}</h6>
                      </td>
                      <td>
                        <span className="badge bg-secondary-subtle text-dark">
                          {item.model?.name || "N/A"}
                        </span>
                      </td>
                      <td>
                        <span className="text-muted small">{item.brand?.name || "N/A"}</span>
                      </td>
                      <td>
                        <span className="text-success fw-bold">
                          ₹{Number(item.price).toLocaleString("en-IN")}
                        </span>
                      </td>
                      <td>
                        {item.status === "Active" ? (
                          <span className="badge-custom badge-active">
                            <span className="badge-dot-indicator"></span>Active
                          </span>
                        ) : (
                          <span className="badge-custom badge-inactive">
                            <span className="badge-dot-indicator"></span>Inactive
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {!isLoading && filteredVariants.length > 0 && (
            <Pagination
              currentPage={currentPage}
              lastPage={lastPage}
              total={totalVariants}
              perPage={perPage}
              onPageChange={(page) => setCurrentPage(page)}
              onPerPageChange={(newPerPage) => {
                setPerPage(newPerPage);
                setCurrentPage(1);
              }}
              perPageOptions={[10, 20, 50, 100]}
              itemName="variants"
            />
          )}
        </div>

        {/* ------------------------------------------------------------------
            ADD VEHICLE VARIANT MODAL (Matches user's exact UI screenshot)
            ------------------------------------------------------------------ */}
        {showAddModal && (
          <div className="modal-backdrop-custom">
            <div className="modal-dialog-custom" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "520px" }}>
              <div className="modal-header-custom d-flex justify-content-between align-items-center">
                <h5 className="modal-title-custom d-flex align-items-center gap-2 text-white mb-0 fs-5 fw-bold">
                  <i className="bi bi-tag-fill text-info"></i> Add Vehicle Variant
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowAddModal(false)}
                ></button>
              </div>

              <form onSubmit={handleAddSubmit}>
                <div className="modal-body-custom py-3">
                  {/* Select Brand Dropdown */}
                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small">
                      Select Brand <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select"
                      required
                      value={formData.brand_id}
                      onChange={(e) => {
                        const newBrandId = e.target.value;
                        const relatedModels = models.filter((m) => String(m.brand_id) === String(newBrandId));
                        setFormData({
                          ...formData,
                          brand_id: newBrandId,
                          model_id: relatedModels[0]?.id || "",
                        });
                      }}
                    >
                      <option value="">Choose Brand</option>
                      {brands.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Select Model Dropdown */}
                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small">
                      Select Model <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select"
                      required
                      value={formData.model_id}
                      onChange={(e) => setFormData({ ...formData, model_id: e.target.value })}
                    >
                      <option value="">Choose Model</option>
                      {availableModelsForAdd.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Variant Name Input */}
                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small">
                      Variant Name <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. ZDI, Fearless Plus, AX7 Luxury, Stealth Black"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    />
                  </div>

                  {/* Price (₹ Ex-Showroom / CSD) Input */}
                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small">
                      Price (₹ Ex-Showroom / CSD) <span className="text-danger">*</span>
                    </label>
                    <div className="input-group">
                      <span
                        className="input-group-text"
                        style={{
                          background: "#181A1B",
                          borderColor: "#33383B",
                          color: "#A3E635",
                          fontWeight: "bold",
                        }}
                      >
                        ₹
                      </span>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="e.g. 1149000"
                        required
                        value={formData.price}
                        onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Status Dropdown */}
                  <div className="mb-2">
                    <label className="form-label text-dark fw-bold small">
                      Status <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select"
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div className="modal-footer-custom d-flex justify-content-end gap-2 pt-3">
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
                    <i className="bi bi-check2"></i>
                    <span>{isSubmitting ? "Saving..." : "Save Variant"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------------
            EDIT VEHICLE VARIANT MODAL
            ------------------------------------------------------------------ */}
        {editVariant && (
          <div className="modal-backdrop-custom">
            <div className="modal-dialog-custom" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "520px" }}>
              <div className="modal-header-custom d-flex justify-content-between align-items-center">
                <h5 className="modal-title-custom d-flex align-items-center gap-2 text-white mb-0 fs-5 fw-bold">
                  <i className="bi bi-pencil-square text-info"></i> Edit Vehicle Variant
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setEditVariant(null)}
                ></button>
              </div>

              <form onSubmit={handleEditSubmit}>
                <div className="modal-body-custom py-3">
                  {/* Select Brand Dropdown */}
                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small">
                      Select Brand <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select"
                      required
                      value={editVariant.brand_id}
                      onChange={(e) => {
                        const newBrandId = e.target.value;
                        const relatedModels = models.filter((m) => String(m.brand_id) === String(newBrandId));
                        setEditVariant({
                          ...editVariant,
                          brand_id: newBrandId,
                          model_id: relatedModels[0]?.id || "",
                        });
                      }}
                    >
                      <option value="">Choose Brand</option>
                      {brands.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Select Model Dropdown */}
                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small">
                      Select Model <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select"
                      required
                      value={editVariant.model_id}
                      onChange={(e) => setEditVariant({ ...editVariant, model_id: e.target.value })}
                    >
                      <option value="">Choose Model</option>
                      {availableModelsForEdit.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Variant Name Input */}
                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small">
                      Variant Name <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. ZDI, Fearless Plus, AX7 Luxury, Stealth Black"
                      required
                      value={editVariant.name}
                      onChange={(e) => setEditVariant({ ...editVariant, name: e.target.value })}
                    />
                  </div>

                  {/* Price (₹ Ex-Showroom / CSD) Input */}
                  <div className="mb-3">
                    <label className="form-label text-dark fw-bold small">
                      Price (₹ Ex-Showroom / CSD) <span className="text-danger">*</span>
                    </label>
                    <div className="input-group">
                      <span
                        className="input-group-text"
                        style={{
                          background: "#181A1B",
                          borderColor: "#33383B",
                          color: "#A3E635",
                          fontWeight: "bold",
                        }}
                      >
                        ₹
                      </span>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="e.g. 1149000"
                        required
                        value={editVariant.price}
                        onChange={(e) => setEditVariant({ ...editVariant, price: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Status Dropdown */}
                  <div className="mb-2">
                    <label className="form-label text-dark fw-bold small">
                      Status <span className="text-danger">*</span>
                    </label>
                    <select
                      className="form-select"
                      value={editVariant.status}
                      onChange={(e) => setEditVariant({ ...editVariant, status: e.target.value })}
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div className="modal-footer-custom d-flex justify-content-end gap-2 pt-3">
                  <button
                    type="button"
                    className="btn btn-outline-custom"
                    onClick={() => setEditVariant(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary d-inline-flex align-items-center gap-1"
                    disabled={isSubmitting}
                  >
                    <i className="bi bi-check2"></i>
                    <span>{isSubmitting ? "Updating..." : "Save Variant"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------------
            DELETE CONFIRMATION MODAL
            ------------------------------------------------------------------ */}
        {deleteTarget && (
          <div className="modal-backdrop-custom">
            <div className="modal-dialog-custom" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "460px" }}>
              <div className="modal-header-custom">
                <h5 className="modal-title-custom text-danger d-flex align-items-center gap-2">
                  <i className="bi bi-exclamation-triangle-fill text-danger"></i> Delete Variant
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => { setDeleteTarget(null); setDeleteError(null); }}
                ></button>
              </div>

              <div className="modal-body-custom">
                {deleteError ? (
                  <div className="alert alert-danger d-flex align-items-start gap-3 mb-0 py-3 px-3 border-0 rounded-3 shadow-sm" style={{ backgroundColor: "#FEF2F2", color: "#991B1B" }}>
                    <i className="bi bi-shield-slash-fill text-danger fs-4 mt-0 flex-shrink-0"></i>
                    <div>
                      <div className="fw-bolder mb-1 fs-6">Deletion Restricted</div>
                      <div className="small" style={{ lineHeight: "1.45" }}>{deleteError}</div>
                    </div>
                  </div>
                ) : (
                  <p className="text-dark mb-0">
                    Are you sure you want to delete vehicle variant <strong>&quot;{deleteTarget.name}&quot;</strong>?
                  </p>
                )}
              </div>

              <div className="modal-footer-custom d-flex justify-content-end gap-2 pt-3">
                <button
                  type="button"
                  className="btn btn-outline-custom"
                  onClick={() => { setDeleteTarget(null); setDeleteError(null); }}
                >
                  {deleteError ? "Close" : "Cancel"}
                </button>
                {!deleteError && (
                  <button
                    type="button"
                    className="btn btn-danger d-inline-flex align-items-center gap-1"
                    onClick={handleDeleteSubmit}
                    disabled={isDeleting}
                  >
                    {isDeleting ? (
                      <>
                        <span className="spinner-border spinner-border-sm me-1" role="status"></span>
                        <span>Checking...</span>
                      </>
                    ) : (
                      "Delete Variant"
                    )}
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
