"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import Pagination from "@/components/common/Pagination";
import CustomLoader from "@/components/common/CustomLoader";
import api from "@/lib/axios";
import { extractApiErrorMessage } from "@/utils/followUpOptions";
import { formatDateDDMMYYYY } from "@/utils/dateFormat";

export default function AdminAppVersionPage() {
  const { showToast } = useToast();

  const [versions, setVersions] = useState([]);
  const [currentLive, setCurrentLive] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [isTogglingMaintenance, setIsTogglingMaintenance] = useState(false);

  // Backend Search & Pagination
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
  });

  // Modals
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    latest_version: "",
    force_update: false,
    message: "",
  });

  const fetchVersions = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        page: currentPage,
        per_page: perPage,
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const res = await api.get("/admin/app-version", { params });
      if (res.data?.status) {
        setVersions(res.data.data || []);
        setCurrentLive(res.data.current || null);
        if (res.data.pagination) {
          setPagination(res.data.pagination);
        }
      }
    } catch (error) {
      showToast(extractApiErrorMessage(error, "Failed to load app versions."), "error");
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, perPage, searchTerm, showToast]);

  const fetchMaintenanceStatus = useCallback(async () => {
    try {
      const res = await api.get("/admin/app-version/maintenance");
      if (res.data?.status) {
        setIsMaintenance(Boolean(res.data?.maintenance ?? res.data?.data?.maintenance));
      }
    } catch (error) {
      console.error("Failed to fetch maintenance status:", error);
    }
  }, []);

  useEffect(() => {
    fetchMaintenanceStatus();
  }, [fetchMaintenanceStatus]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchVersions();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchVersions]);

  const handleToggleMaintenance = async () => {
    const nextValue = !isMaintenance;
    setIsTogglingMaintenance(true);
    try {
      const res = await api.post("/admin/app-version/maintenance", {
        maintenance: nextValue,
      });
      if (res.data?.status) {
        const updated = Boolean(res.data?.maintenance ?? res.data?.data?.maintenance ?? nextValue);
        setIsMaintenance(updated);
        showToast(
          res.data.message || (updated ? "Maintenance mode turned ON." : "Maintenance mode turned OFF."),
          "success"
        );
      }
    } catch (error) {
      showToast(extractApiErrorMessage(error, "Failed to update maintenance status."), "error");
    } finally {
      setIsTogglingMaintenance(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingItem(null);
    setFormData({
      latest_version: "",
      force_update: false,
      message: "",
    });
    setShowFormModal(true);
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    setFormData({
      latest_version: item.latest_version || "",
      force_update: Boolean(item.force_update),
      message: item.message || "",
    });
    setShowFormModal(true);
  };

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (!formData.latest_version.trim()) {
      showToast("Please enter a version number (e.g. 1.1).", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        latest_version: formData.latest_version.trim(),
        force_update: Boolean(formData.force_update),
        message: formData.message.trim(),
      };

      const res = editingItem
        ? await api.put(`/admin/app-version/${editingItem.id}`, payload)
        : await api.post("/admin/app-version", payload);

      if (res.data?.status) {
        showToast(
          res.data.message || (editingItem ? "Version updated!" : "New app version published!"),
          "success"
        );
        setShowFormModal(false);
        setEditingItem(null);
        setCurrentPage(1);
        fetchVersions();
      }
    } catch (error) {
      showToast(extractApiErrorMessage(error, "Failed to save app version."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    try {
      const res = await api.delete(`/admin/app-version/${deleteTarget.id}`);
      if (res.data?.status) {
        showToast(res.data.message || "App version deleted!", "success");
        setDeleteTarget(null);
        fetchVersions();
      }
    } catch (error) {
      showToast(extractApiErrorMessage(error, "Failed to delete app version."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDate = (iso) => {
    if (!iso) return "-";
    try {
      return formatDateDDMMYYYY(iso);
    } catch {
      return iso;
    }
  };

  return (
    <AdminLayout>
      {isLoading && <CustomLoader variant="page" text="Loading app versions..." />}

      <div className="page-body">
        {/* Header & Breadcrumbs */}
        <div className="page-header-wrapper mb-4">
          <div>
            <ul className="breadcrumb-custom">
              <li className="breadcrumb-item">
                <Link href="/admin/dashboard">Home</Link>
              </li>
              <li className="breadcrumb-item active">App Version Control</li>
            </ul>
            <h1 className="page-title mt-1">Mobile App Force Update</h1>

          </div>

          <div className="page-header-actions d-flex align-items-center gap-3 flex-wrap">
            <div className="d-flex align-items-center gap-2 bg-white border rounded-3 px-3 py-2 shadow-sm">
              <i className={`bi bi-tools ${isMaintenance ? "text-danger" : "text-secondary"}`}></i>
              <label
                htmlFor="appMaintenanceSwitch"
                className="fw-semibold small text-dark mb-0"
                style={{ cursor: "pointer", userSelect: "none" }}
              >
                Maintenance
              </label>
              <span
                className={`badge rounded-pill px-2 py-1 ${
                  isMaintenance
                    ? "bg-danger-subtle text-danger border border-danger-subtle"
                    : "bg-secondary-subtle text-secondary border border-secondary-subtle"
                }`}
                style={{ fontSize: "11px" }}
              >
                {isMaintenance ? "ON" : "OFF"}
              </span>
              <div className="form-check form-switch mb-0 ms-1">
                <input
                  id="appMaintenanceSwitch"
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  checked={isMaintenance}
                  disabled={isTogglingMaintenance}
                  onChange={handleToggleMaintenance}
                  style={{ cursor: isTogglingMaintenance ? "not-allowed" : "pointer", width: "2.4em", height: "1.25em" }}
                  aria-label="Toggle Maintenance Mode"
                />
              </div>
              {isTogglingMaintenance && <CustomLoader variant="inline" />}
            </div>

            <button
              type="button"
              className="btn btn-primary d-flex align-items-center gap-2"
              onClick={handleOpenCreate}
            >
              <i className="bi bi-plus-circle"></i>
              <span>Add New Version</span>
            </button>
          </div>
        </div>

        {/* Summary Stat Cards */}
        <div className="row g-3 mb-4">
          <div className="col-xl-4 col-sm-6">
            <div className="card stat-card shadow-sm border-0">
              <div className="stat-card-header">
                <span className="stat-card-title">Live App Version</span>
                <div className="stat-icon-box primary">
                  <i className="bi bi-phone-fill"></i>
                </div>
              </div>
              <div className="stat-card-value text-dark">
                v{currentLive?.latest_version || "1.0"}
              </div>
              {/* <span className="text-primary small fw-semibold">
                Served on Public
              </span> */}
            </div>
          </div>

          <div className="col-xl-4 col-sm-6">
            <div className="card stat-card shadow-sm border-0">
              <div className="stat-card-header">
                <span className="stat-card-title">Live Update Type</span>
                <div className={`stat-icon-box ${currentLive?.force_update ? "danger" : "info"}`}>
                  <i className={`bi ${currentLive?.force_update ? "bi-exclamation-triangle-fill" : "bi-arrow-up-circle-fill"}`}></i>
                </div>
              </div>
              <div className={`stat-card-value ${currentLive?.force_update ? "text-danger" : "text-primary"}`}>
                {currentLive?.force_update ? "Major" : "Minor"}
              </div>
              {/* <span className="text-muted small fw-semibold">
                {currentLive?.force_update ? "Force Update" : "Optional Update"}
              </span> */}
            </div>
          </div>

          <div className="col-xl-4 col-sm-12">
            <div className="card stat-card shadow-sm border-0">
              <div className="stat-card-header">
                <span className="stat-card-title">Total Version Releases</span>
                <div className="stat-icon-box info">
                  <i className="bi bi-layers-fill"></i>
                </div>
              </div>
              <div className="stat-card-value text-dark">
                {pagination.total ?? versions.length}
              </div>
             
            </div>
          </div>
        </div>

        {/* Table Card with Clean Search & Backend Pagination */}
        <div className="card shadow-sm border-0">
          <div className="card-header d-flex justify-content-between align-items-center flex-wrap gap-2 py-3">
            <div className="d-flex align-items-center gap-2">
              <h5 className="card-title mb-0">App Version History</h5>
              <span className="badge bg-primary-subtle text-primary rounded-pill px-2">
                {pagination.total ?? versions.length} Releases
              </span>
            </div>

            <div className="d-flex align-items-center gap-2">
              <div className="input-group input-group-sm" style={{ width: "260px" }}>
                <span className="input-group-text bg-white border-end-0">
                  <i className="bi bi-search text-muted"></i>
                </span>
                <input
                  type="text"
                  className="form-control border-start-0"
                  placeholder="Search version, message..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                />
                {searchTerm && (
                  <button
                    type="button"
                    className="btn btn-outline-secondary border-start-0"
                    onClick={() => {
                      setSearchTerm("");
                      setCurrentPage(1);
                    }}
                  >
                    <i className="bi bi-x"></i>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="table-responsive">
            <table className="table table-custom mb-0">
              <thead>
                <tr>
                  <th style={{ width: "60px" }}>No</th>
                  <th style={{ width: "110px" }} className="text-center">Actions</th>
                  <th style={{ width: "150px" }}>Version</th>
                  <th style={{ width: "140px" }}>Update Type</th>
                  <th>Update Message</th>
                  <th style={{ width: "140px" }}>Created Date</th>
                </tr>
              </thead>
              <tbody>
                {versions.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center py-5 text-muted">
                      <i className="bi bi-phone fs-1 d-block mb-2 opacity-50"></i>
                      <p className="mb-2 fw-semibold">No app versions found.</p>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={handleOpenCreate}
                      >
                        <i className="bi bi-plus-circle me-1"></i> Create First Version
                      </button>
                    </td>
                  </tr>
                ) : (
                  versions.map((item, idx) => {
                    const isLive = currentLive && Number(currentLive.id) === Number(item.id);
                    return (
                      <tr key={item.id}>
                        <td className="text-muted small fw-semibold">
                          {(currentPage - 1) * perPage + idx + 1}
                        </td>
                        <td className="text-center">
                          <div className="table-actions justify-content-center">
                            <button
                              type="button"
                              className="btn-action btn-edit"
                              title="Edit Version"
                              onClick={() => handleOpenEdit(item)}
                            >
                              <i className="bi bi-pencil"></i>
                            </button>
                            <button
                              type="button"
                              className="btn-action btn-delete"
                              title="Delete Version"
                              onClick={() => setDeleteTarget(item)}
                            >
                              <i className="bi bi-trash"></i>
                            </button>
                          </div>
                        </td>
                        <td>
                          <div className="d-flex align-items-center gap-2">
                            <span className="fw-bold text-dark">v{item.latest_version}</span>
                            {isLive && (
                              <span className="badge bg-success-subtle text-success border border-success-subtle">
                                LIVE
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          {item.force_update ? (
                            <span className="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1">
                              Major
                            </span>
                          ) : (
                            <span className="badge bg-info-subtle text-primary border border-info-subtle px-2 py-1">
                              Minor
                            </span>
                          )}
                        </td>
                        <td className="small text-dark">
                          {item.message || <span className="text-muted">-</span>}
                        </td>
                        <td className="small text-muted">
                          {formatDate(item.created_at)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={pagination.current_page || currentPage}
            lastPage={pagination.last_page || 1}
            total={pagination.total || 0}
            perPage={perPage}
            onPageChange={(p) => setCurrentPage(p)}
            onPerPageChange={(pp) => {
              setPerPage(pp);
              setCurrentPage(1);
            }}
            itemName="versions"
          />
        </div>
      </div>

      {/* Create / Edit Version Modal */}
      {showFormModal && (
        <div
          className="modal-backdrop-custom"
          onClick={() => !isSubmitting && setShowFormModal(false)}
        >
          <div
            className="modal-dialog-custom"
            style={{ maxWidth: "520px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header-custom d-flex justify-content-between align-items-center">
              <h5 className="modal-title-custom text-white mb-0">
                <i className="bi bi-phone-flip me-2"></i>
                {editingItem ? `Edit Version v${editingItem.latest_version}` : "Publish New App Version"}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => !isSubmitting && setShowFormModal(false)}
              ></button>
            </div>

            <form onSubmit={handleSubmitForm}>
              <div className="modal-body-custom p-4">
                <div className="mb-3">
                  <label className="form-label fw-semibold small">
                    Latest Version <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. 1.1"
                    value={formData.latest_version}
                    onChange={(e) =>
                      setFormData({ ...formData, latest_version: e.target.value })
                    }
                    required
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label fw-semibold small">
                    Update Type <span className="text-danger">*</span>
                  </label>
                  <div className="row g-2">
                    <div className="col-6">
                      <button
                        type="button"
                        className={`btn w-100 py-2 border text-start d-flex align-items-center justify-content-between ${
                          !formData.force_update
                            ? "btn-primary text-white border-primary"
                            : "btn-light text-dark"
                        }`}
                        onClick={() => setFormData({ ...formData, force_update: false })}
                      >
                        <span>
                          <strong className="d-block">Minor</strong>
                          <small className={!formData.force_update ? "text-white-50" : "text-muted"}>
                            Optional Update
                          </small>
                        </span>
                        <i className={`bi ${!formData.force_update ? "bi-check-circle-fill" : "bi-circle"}`}></i>
                      </button>
                    </div>
                    <div className="col-6">
                      <button
                        type="button"
                        className={`btn w-100 py-2 border text-start d-flex align-items-center justify-content-between ${
                          formData.force_update
                            ? "btn-danger text-white border-danger"
                            : "btn-light text-dark"
                        }`}
                        onClick={() => setFormData({ ...formData, force_update: true })}
                      >
                        <span>
                          <strong className="d-block">Major</strong>
                          <small className={formData.force_update ? "text-white-50" : "text-muted"}>
                            Force Update
                          </small>
                        </span>
                        <i className={`bi ${formData.force_update ? "bi-check-circle-fill" : "bi-circle"}`}></i>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="mb-0">
                  <label className="form-label fw-semibold small">
                    Update Message
                  </label>
                  <textarea
                    rows="3"
                    className="form-control"
                    placeholder="Optional update message..."
                    value={formData.message}
                    onChange={(e) =>
                      setFormData({ ...formData, message: e.target.value })
                    }
                  ></textarea>
                </div>
              </div>

              <div className="modal-footer-custom d-flex justify-content-end gap-2 px-4 py-3 border-top bg-light">
                <button
                  type="button"
                  className="btn btn-outline-custom"
                  disabled={isSubmitting}
                  onClick={() => setShowFormModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary d-flex align-items-center gap-2"
                  disabled={isSubmitting}
                >
                  {isSubmitting && <CustomLoader variant="inline" />}
                  <span>{editingItem ? "Update Version" : "Publish Version"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="modal-backdrop-custom"
          onClick={() => !isSubmitting && setDeleteTarget(null)}
        >
          <div
            className="modal-dialog-custom"
            style={{ maxWidth: "420px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header-custom bg-danger d-flex justify-content-between align-items-center">
              <h5 className="modal-title-custom text-white mb-0">
                Delete App Version
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => !isSubmitting && setDeleteTarget(null)}
              ></button>
            </div>
            <div className="modal-body-custom p-4">
              <p className="mb-0">
                Are you sure you want to delete version{" "}
                <strong>v{deleteTarget.latest_version}</strong>?
              </p>
            </div>
            <div className="modal-footer-custom d-flex justify-content-end gap-2 px-4 py-3 border-top bg-light">
              <button
                type="button"
                className="btn btn-outline-custom"
                disabled={isSubmitting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={isSubmitting}
                onClick={handleDeleteConfirm}
              >
                {isSubmitting && <CustomLoader variant="inline" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
