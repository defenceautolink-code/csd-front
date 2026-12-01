"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import AdminLayout from "@/app/components/AdminLayout";
import { useToast } from "@/app/components/Toast";
import priceMasterApi from "@/services/priceMasterApi";
import api from "@/lib/axios";
import Pagination from "@/components/common/Pagination";
import { logActivity } from "@/utils/activityLogger";

// Ordered list of all 11 Vehicle Price Master breakdown fields
const PRICE_FIELDS = [
  { key: "csd_price", label: "CSD Price", minWidth: "160px" },
  { key: "gujarat_rto", label: "Gujarat RTO", minWidth: "150px" },
  { key: "bh_rto", label: "BH RTO", minWidth: "145px" },
  { key: "crtm", label: "CRTM", minWidth: "145px" },
  { key: "insurance", label: "Insurance", minWidth: "150px" },
  { key: "accessories", label: "Accessories", minWidth: "150px" },
  { key: "amc", label: "AMC", minWidth: "145px" },
  { key: "ms_rewards", label: "MS Rewards", minWidth: "150px" },
  { key: "service_charge", label: "Service Charge", minWidth: "155px" },
  { key: "model_difference", label: "Model Difference", minWidth: "165px" },
  { key: "transportation", label: "Transportation", minWidth: "155px" },
];

// Currency formatter
const formatCurrency = (val) => {
  if (val === null || val === undefined || val === "" || isNaN(val)) return "-";
  const num = Number(val);
  if (num === 0) return "-";
  return "₹" + num.toLocaleString("en-IN");
};

const getStoredFieldValue = (variant, fieldKey) => {
  if (!variant) return 0;
  if (fieldKey === "csd_price") {
    return Number(variant.ex_showroom_price > 0 ? variant.ex_showroom_price : variant.price || 0);
  }
  return Number(variant[fieldKey] ?? 0);
};

const buildRowStateFromVariant = (variant) => {
  const row = {};
  PRICE_FIELDS.forEach(({ key }) => {
    row[key] = getStoredFieldValue(variant, key);
  });
  return row;
};

const toNumericAmount = (val) => {
  if (val === "" || val === null || val === undefined) return 0;
  const num = Number(val);
  return isNaN(num) || num < 0 ? 0 : num;
};

const EXTRA_PRICE_FIELDS = PRICE_FIELDS.filter((f) => f.key !== "csd_price");

export default function UpdatePricePage() {
  const { showToast } = useToast();

  // Loading states
  const [loading, setLoading] = useState(true);
  const [savingRowId, setSavingRowId] = useState(null);
  const [savingBulk, setSavingBulk] = useState(false);

  // Master Data
  const [variants, setVariants] = useState([]);
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);

  // Editable breakdown map: { [variantId]: { csd_price, gujarat_rto, ... } }
  const [priceRows, setPriceRows] = useState({});

  // Checkbox selection: Array of selected variant IDs
  const [selectedIds, setSelectedIds] = useState([]);

  // Filter & Search states
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedBrandId, setSelectedBrandId] = useState("");
  const [selectedModelId, setSelectedModelId] = useState("");
  const [selectedVariantId, setSelectedVariantId] = useState("");

  // Quick batch field & price input for selected variants
  const [bulkField, setBulkField] = useState("csd_price");
  const [quickAdjustValue, setQuickAdjustValue] = useState("");

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(15);

  // Easy-editing view states
  const [focusFieldKey, setFocusFieldKey] = useState("none");
  const [expandedVariantIds, setExpandedVariantIds] = useState([]);
  const [savingAllChanged, setSavingAllChanged] = useState(false);

  // Fetch all initial data
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [variantsSettled, brandsSettled, modelsSettled] = await Promise.allSettled([
        priceMasterApi.getVariants({ all: 1 }),
        api.get("/brands?all=1"),
        api.get("/models?all=1"),
      ]);

      const variantsRes = variantsSettled.status === "fulfilled" ? variantsSettled.value : null;
      const brandsRes = brandsSettled.status === "fulfilled" ? brandsSettled.value : null;
      const modelsRes = modelsSettled.status === "fulfilled" ? modelsSettled.value : null;

      const variantsList = variantsRes?.data || [];
      let brandsList = brandsRes?.data?.data || brandsRes?.data || [];
      let modelsList = modelsRes?.data?.data || modelsRes?.data || [];

      if ((!brandsList || brandsList.length === 0) && variantsList.length > 0) {
        const uniqueBrandsMap = new Map();
        variantsList.forEach((v) => {
          if (v.brand?.id && !uniqueBrandsMap.has(v.brand.id)) {
            uniqueBrandsMap.set(v.brand.id, v.brand);
          }
        });
        brandsList = Array.from(uniqueBrandsMap.values());
      }

      if ((!modelsList || modelsList.length === 0) && variantsList.length > 0) {
        const uniqueModelsMap = new Map();
        variantsList.forEach((v) => {
          if (v.model?.id && !uniqueModelsMap.has(v.model.id)) {
            uniqueModelsMap.set(v.model.id, v.model);
          }
        });
        modelsList = Array.from(uniqueModelsMap.values());
      }

      setVariants(variantsList);
      setBrands(brandsList);
      setModels(modelsList);

      // Initialize all 11 fields per variant (defaulting to 0 if unset)
      const initialRows = {};
      variantsList.forEach((v) => {
        initialRows[v.id] = buildRowStateFromVariant(v);
      });
      setPriceRows(initialRows);

      if (variantsSettled.status === "rejected") {
        console.error("Variants request rejected:", variantsSettled.reason);
        showToast("Failed to load vehicle variants from server.", "error");
      }
    } catch (err) {
      console.error("Failed to load vehicle price master data:", err);
      showToast("Failed to load vehicle price master data.", "error");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Models filtered for the currently selected brand
  const filteredModelsForDropdown = useMemo(() => {
    if (!selectedBrandId) return models;
    return models.filter((m) => String(m.brand_id) === String(selectedBrandId));
  }, [models, selectedBrandId]);

  // Variants filtered for the currently selected brand and model
  const filteredVariantsForDropdown = useMemo(() => {
    let list = variants;
    if (selectedBrandId) {
      list = list.filter((v) => {
        const vBrandId = v.brand_id || v.brand?.id;
        return String(vBrandId) === String(selectedBrandId);
      });
    }
    if (selectedModelId) {
      list = list.filter((v) => {
        const vModelId = v.model_id || v.model?.id;
        return String(vModelId) === String(selectedModelId);
      });
    }
    return list;
  }, [variants, selectedBrandId, selectedModelId]);

  const handleBrandFilterChange = (newBrandId) => {
    setSelectedBrandId(newBrandId);
    setSelectedModelId("");
    setSelectedVariantId("");
    setCurrentPage(1);
  };

  const handleModelFilterChange = (newModelId) => {
    setSelectedModelId(newModelId);
    setSelectedVariantId("");
    setCurrentPage(1);
  };

  const handleClearFilters = () => {
    setSearchTerm("");
    setSelectedBrandId("");
    setSelectedModelId("");
    setSelectedVariantId("");
    setCurrentPage(1);
  };

  // Filtered variants based on Search, Brand, Model, and Variant
  const filteredVariants = useMemo(() => {
    return variants.filter((v) => {
      if (selectedBrandId) {
        const vBrandId = v.brand_id || v.brand?.id;
        if (String(vBrandId) !== String(selectedBrandId)) return false;
      }

      if (selectedModelId) {
        const vModelId = v.model_id || v.model?.id;
        if (String(vModelId) !== String(selectedModelId)) return false;
      }

      if (selectedVariantId) {
        if (String(v.id) !== String(selectedVariantId)) return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const vName = (v.name || "").toLowerCase();
        const mName = (v.model?.name || v.model_name || "").toLowerCase();
        const bName = (v.brand?.name || v.brand_name || "").toLowerCase();
        if (!vName.includes(q) && !mName.includes(q) && !bName.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [variants, selectedBrandId, selectedModelId, selectedVariantId, searchTerm]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedBrandId, selectedModelId, selectedVariantId]);

  // Pagination slicing
  const totalRecords = filteredVariants.length;
  const lastPage = Math.max(1, Math.ceil(totalRecords / perPage));
  const paginatedVariants = useMemo(() => {
    const start = (currentPage - 1) * perPage;
    return filteredVariants.slice(start, start + perPage);
  }, [filteredVariants, currentPage, perPage]);

  // Handle inline field change for a variant row
  const handleFieldChange = (variantId, fieldKey, newVal) => {
    setPriceRows((prev) => ({
      ...prev,
      [variantId]: {
        ...(prev[variantId] || {}),
        [fieldKey]: newVal,
      },
    }));
  };

  // Checkbox: Select / Deselect individual
  const toggleSelectRow = (variantId) => {
    setSelectedIds((prev) =>
      prev.includes(variantId)
        ? prev.filter((id) => id !== variantId)
        : [...prev, variantId]
    );
  };

  const isAllCurrentSelected =
    paginatedVariants.length > 0 &&
    paginatedVariants.every((v) => selectedIds.includes(v.id));

  const toggleSelectAllCurrent = () => {
    if (isAllCurrentSelected) {
      const currentIds = paginatedVariants.map((v) => v.id);
      setSelectedIds((prev) => prev.filter((id) => !currentIds.includes(id)));
    } else {
      const currentIds = paginatedVariants.map((v) => v.id);
      setSelectedIds((prev) => Array.from(new Set([...prev, ...currentIds])));
    }
  };

  const buildUpdatePayloadForRow = (variant, rowValues) => {
    const row = rowValues || buildRowStateFromVariant(variant);
    const csdPrice = toNumericAmount(row.csd_price);
    return {
      id: variant.id,
      revised_price: csdPrice,
      gujarat_rto: toNumericAmount(row.gujarat_rto),
      bh_rto: toNumericAmount(row.bh_rto),
      crtm: toNumericAmount(row.crtm),
      insurance: toNumericAmount(row.insurance),
      accessories: toNumericAmount(row.accessories),
      amc: toNumericAmount(row.amc),
      ms_rewards: toNumericAmount(row.ms_rewards),
      service_charge: toNumericAmount(row.service_charge),
      model_difference: toNumericAmount(row.model_difference),
      transportation: toNumericAmount(row.transportation),
    };
  };

  const applyUpdatedVariantState = (oldVariant, payloadItem, backendItem) => {
    const oldCsdPrice = getStoredFieldValue(oldVariant, "csd_price");
    const nextCsdPrice = payloadItem.revised_price;
    const nextPrevPrice =
      backendItem?.previous_price !== undefined
        ? backendItem.previous_price
        : oldCsdPrice !== nextCsdPrice && oldCsdPrice > 0
          ? oldCsdPrice
          : oldVariant.previous_price;

    return {
      ...oldVariant,
      previous_price: nextPrevPrice,
      price: nextCsdPrice,
      ex_showroom_price: nextCsdPrice,
      gujarat_rto: payloadItem.gujarat_rto,
      bh_rto: payloadItem.bh_rto,
      crtm: payloadItem.crtm,
      insurance: payloadItem.insurance,
      accessories: payloadItem.accessories,
      amc: payloadItem.amc,
      ms_rewards: payloadItem.ms_rewards,
      service_charge: payloadItem.service_charge,
      model_difference: payloadItem.model_difference,
      transportation: payloadItem.transportation,
      on_road_price: backendItem?.on_road_price ?? oldVariant.on_road_price,
      calculated_on_road_price: backendItem?.calculated_on_road_price ?? oldVariant.calculated_on_road_price,
    };
  };

  // Apply bulk value locally to selected rows for chosen field
  const handleApplyBulkFieldLocally = () => {
    if (selectedIds.length === 0) {
      showToast("Please select at least one variant using checkboxes.", "warning");
      return;
    }
    if (quickAdjustValue === "" || isNaN(quickAdjustValue) || Number(quickAdjustValue) < 0) {
      showToast("Please enter a valid non-negative amount.", "warning");
      return;
    }
    const numVal = Number(quickAdjustValue);
    setPriceRows((prev) => {
      const next = { ...prev };
      selectedIds.forEach((id) => {
        const v = variants.find((item) => item.id === id);
        next[id] = {
          ...(next[id] || buildRowStateFromVariant(v)),
          [bulkField]: numVal,
        };
      });
      return next;
    });
    const fieldLabel = PRICE_FIELDS.find((f) => f.key === bulkField)?.label || bulkField;
    showToast(`Applied ₹${numVal.toLocaleString("en-IN")} to "${fieldLabel}" for ${selectedIds.length} selected variants. Click Save to persist.`, "info");
  };

  const toggleExpandedVariant = (variantId) => {
          setExpandedVariantIds((prev) =>
            prev.includes(variantId) ? prev.filter((id) => id !== variantId) : [...prev, variantId]
          );
        };

        const handleResetRow = (variant) => {
          setPriceRows((prev) => ({
            ...prev,
            [variant.id]: buildRowStateFromVariant(variant),
          }));
        };

        const isRowDirty = useCallback(
          (variant) => {
            const row = priceRows[variant.id] || buildRowStateFromVariant(variant);
            return PRICE_FIELDS.some(
              (f) => getStoredFieldValue(variant, f.key) !== toNumericAmount(row[f.key])
            );
          },
          [priceRows]
        );

        const changedVariantsList = useMemo(
          () => variants.filter((v) => isRowDirty(v)),
          [variants, isRowDirty]
        );

        const handleSaveAllChanged = async () => {
          if (changedVariantsList.length === 0) return;

          const itemsToUpdate = [];
          for (const v of changedVariantsList) {
            const row = priceRows[v.id] || buildRowStateFromVariant(v);
            for (const f of PRICE_FIELDS) {
              const val = row[f.key];
              if (val !== "" && (isNaN(val) || Number(val) < 0)) {
                showToast(`Invalid ${f.label} for variant: ${v?.name || v.id}`, "error");
                return;
              }
            }
            itemsToUpdate.push(buildUpdatePayloadForRow(v, row));
          }

          setSavingAllChanged(true);
          try {
            const res = await priceMasterApi.bulkUpdatePrices({ variants: itemsToUpdate });
            const backendMap = new Map();
            if (Array.isArray(res?.data)) {
              res.data.forEach((item) => backendMap.set(item.id, item));
            }
            const payloadMap = new Map(itemsToUpdate.map((u) => [u.id, u]));

            setVariants((prev) =>
              prev.map((v) => {
                const pItem = payloadMap.get(v.id);
                return pItem ? applyUpdatedVariantState(v, pItem, backendMap.get(v.id)) : v;
              })
            );
            showToast(
              res?.message || `Saved changes for ${itemsToUpdate.length} variants!`,
              "success"
            );
          } catch (err) {
            console.error(err);
            showToast(err.response?.data?.message || err.message || "Failed to save changes", "error");
          } finally {
            setSavingAllChanged(false);
          }
        };

        const renderPriceInput = (variant, field, minInputWidth = "95px") => {
          const rowData = priceRows[variant.id] || buildRowStateFromVariant(variant);
          const storedVal = getStoredFieldValue(variant, field.key);
          const inputVal = rowData[field.key] ?? 0;
          const fieldChanged = toNumericAmount(inputVal) !== storedVal;

          return (
            <div className="input-group input-group-sm flex-nowrap" style={{ minWidth: "125px" }}>
              <span
                className="input-group-text bg-light text-muted fw-bold px-2 flex-shrink-0"
                style={{ borderColor: fieldChanged ? "#eab308" : "#ced4da" }}
              >
                ₹
              </span>
              <input
                type="number"
                className={`form-control font-monospace fw-semibold text-dark ${fieldChanged ? "border-warning bg-warning-subtle text-dark" : ""
                  }`}
                style={{
                  borderColor: fieldChanged ? "#eab308" : "#ced4da",
                  minWidth: minInputWidth,
                }}
                value={inputVal}
                onChange={(e) => handleFieldChange(variant.id, field.key, e.target.value)}
                placeholder="0"
                min="0"
              />
            </div>
          );
        };

        // 1. Single Variant Quick Update (saves all 11 fields)
        const handleSaveSingleRow = async (variant) => {
          const row = priceRows[variant.id] || buildRowStateFromVariant(variant);
          const csdVal = row.csd_price;
          if (csdVal === "" || isNaN(csdVal) || Number(csdVal) < 0) {
            showToast("Please enter a valid CSD price (0 or greater).", "error");
            return;
          }

          for (const f of PRICE_FIELDS) {
            const val = row[f.key];
            if (val !== "" && (isNaN(val) || Number(val) < 0)) {
              showToast(`Please enter a valid non-negative value for ${f.label}.`, "error");
              return;
            }
          }

          const payloadItem = buildUpdatePayloadForRow(variant, row);
          setSavingRowId(variant.id);
          try {
            const res = await priceMasterApi.updateSingleVariantPrice(variant.id, payloadItem, {
              brand_id: variant.brand_id || variant.brand?.id,
              model_id: variant.model_id || variant.model?.id,
              name: variant.name,
              status: variant.status || "Active",
            });

            const backendUpdated = Array.isArray(res?.data) ? res.data[0] : res?.data;
            setVariants((prev) =>
              prev.map((v) => (v.id === variant.id ? applyUpdatedVariantState(v, payloadItem, backendUpdated) : v))
            );
            setPriceRows((prev) => ({
              ...prev,
              [variant.id]: {
                csd_price: payloadItem.revised_price,
                gujarat_rto: payloadItem.gujarat_rto,
                bh_rto: payloadItem.bh_rto,
                crtm: payloadItem.crtm,
                insurance: payloadItem.insurance,
                accessories: payloadItem.accessories,
                amc: payloadItem.amc,
                ms_rewards: payloadItem.ms_rewards,
                service_charge: payloadItem.service_charge,
                model_difference: payloadItem.model_difference,
                transportation: payloadItem.transportation,
              },
            }));

            showToast(`Pricing breakdown for "${variant.name}" saved successfully!`, "success");
          } catch (err) {
            console.error(err);
            showToast(err.response?.data?.message || err.message || "Failed to update price", "error");
          } finally {
            setSavingRowId(null);
          }
        };

        // 2. Bulk Update Selected Variants
        const handleBulkUpdate = async () => {
          if (selectedIds.length === 0) {
            showToast("Please select at least one variant using checkboxes.", "warning");
            return;
          }

          // If user typed a value in the top bar, apply it to bulkField on selected rows before saving
          const workingRows = { ...priceRows };
          if (quickAdjustValue !== "") {
            const val = parseFloat(quickAdjustValue);
            if (isNaN(val) || val < 0) {
              showToast("Please enter a valid non-negative bulk amount.", "error");
              return;
            }
            selectedIds.forEach((id) => {
              const v = variants.find((item) => item.id === id);
              workingRows[id] = {
                ...(workingRows[id] || buildRowStateFromVariant(v)),
                [bulkField]: val,
              };
            });
            setPriceRows(workingRows);
          }

          const itemsToUpdate = [];
          for (const id of selectedIds) {
            const v = variants.find((item) => item.id === id);
            if (!v) continue;
            const row = workingRows[id] || buildRowStateFromVariant(v);
            for (const f of PRICE_FIELDS) {
              const val = row[f.key];
              if (val !== "" && (isNaN(val) || Number(val) < 0)) {
                showToast(`Invalid ${f.label} for variant: ${v?.name || id}`, "error");
                return;
              }
            }
            itemsToUpdate.push(buildUpdatePayloadForRow(v, row));
          }

          setSavingBulk(true);
          try {
            const res = await priceMasterApi.bulkUpdatePrices({
              variants: itemsToUpdate,
            });

            const backendMap = new Map();
            if (Array.isArray(res?.data)) {
              res.data.forEach((item) => backendMap.set(item.id, item));
            }

            const payloadMap = new Map(itemsToUpdate.map((u) => [u.id, u]));

            setVariants((prev) =>
              prev.map((v) => {
                const payloadItem = payloadMap.get(v.id);
                if (!payloadItem) return v;
                return applyUpdatedVariantState(v, payloadItem, backendMap.get(v.id));
              })
            );

            setPriceRows((prev) => {
              const next = { ...prev };
              itemsToUpdate.forEach((item) => {
                next[item.id] = {
                  csd_price: item.revised_price,
                  gujarat_rto: item.gujarat_rto,
                  bh_rto: item.bh_rto,
                  crtm: item.crtm,
                  insurance: item.insurance,
                  accessories: item.accessories,
                  amc: item.amc,
                  ms_rewards: item.ms_rewards,
                  service_charge: item.service_charge,
                  model_difference: item.model_difference,
                  transportation: item.transportation,
                };
              });
              return next;
            });

            setSelectedIds([]);
            setQuickAdjustValue("");
            showToast(
              res?.message || `${itemsToUpdate.length} Variant prices updated successfully!`,
              "success"
            );
          } catch (err) {
            console.error(err);
            showToast(err.response?.data?.message || err.message || "Bulk price update failed", "error");
          } finally {
            setSavingBulk(false);
          }
        };

        // Export CSV of Current & Revised Breakdown Prices
        const handleExportPriceMaster = () => {
          try {
            showToast("Generating vehicle price master sheet...", "info");
            const headers = [
              "ID",
              "Brand",
              "Model",
              "Variant Name",
              "Previous CSD Price (₹)",
              ...PRICE_FIELDS.map((f) => `${f.label} (₹)`),
              "Status",
            ];

            const rows = [
              headers,
              ...filteredVariants.map((v) => {
                const row = priceRows[v.id] || buildRowStateFromVariant(v);
                const prev = v.previous_price ? Number(v.previous_price) : "";
                return [
                  v.id,
                  v.brand?.name || v.brand_name || "",
                  v.model?.name || v.model_name || "",
                  v.name,
                  prev !== "" ? prev : "-",
                  ...PRICE_FIELDS.map((f) => toNumericAmount(row[f.key])),
                  v.status || "Active",
                ];
              }),
            ];

            const csvContent = "data:text/csv;charset=utf-8," + rows.map((e) => e.join(",")).join("\n");
            const encodedUri = encodeURI(csvContent);
            const link = document.createElement("a");
            link.setAttribute("href", encodedUri);
            link.setAttribute("download", `vehicle_price_master_${new Date().toISOString().slice(0, 10)}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            showToast("Price master exported successfully!", "success");

            logActivity("Vehicle Pricing", "export", {
              count: filteredVariants.length,
              format: "CSV",
            });
          } catch (err) {
            console.error(err);
            showToast("Export failed", "error");
          }
        };

        return (
          <AdminLayout>
            <div className="page-body">
              {/* Page Breadcrumbs & Header Actions */}
              <div className="page-header-wrapper mb-3">
                <div>
                  <ul className="breadcrumb-custom">
                    <li className="breadcrumb-item">
                      <Link href="/admin/dashboard">Home</Link>
                    </li>
                    <li className="breadcrumb-item">
                      <span>Master Data</span>
                    </li>
                    <li className="breadcrumb-item active">Vehicle Price Master</li>
                  </ul>
                  <h1 className="page-title mt-1 d-flex align-items-center gap-2">
                    <i className="bi bi-tags-fill text-primary"></i>
                    Vehicle Price Master &amp; Bulk Updater
                  </h1>
                  <p className="text-muted small mb-0">
                    Manage CSD Price, Gujarat RTO, BH RTO, CRTM, Insurance, Accessories, AMC, MS Rewards, Service Charge, Model Difference, and Transportation in bulk or per variant.
                  </p>
                </div>

                <div className="page-header-actions d-flex align-items-center gap-2">
                  <Link href="/admin/quotation" className="btn btn-outline-custom">
                    <i className="bi bi-file-earmark-spreadsheet-fill text-primary"></i>
                    <span>Send Quotation</span>
                  </Link>
                  <button className="btn btn-primary" onClick={handleExportPriceMaster}>
                    <i className="bi bi-file-earmark-arrow-down"></i>
                    <span>Export Price Sheet</span>
                  </button>
                </div>
              </div>

              {/* =========================================================================
            TOP FILTER & SEARCH TOOLBAR (CASCADING BRAND -> MODEL -> SEARCH)
            ========================================================================= */}
              <div
                className="card border-0 shadow-sm mb-3"
                style={{
                  background: "linear-gradient(135deg, rgba(88, 99, 42, 0.05), rgba(19, 28, 39, 0.02))",
                  border: "1px solid var(--border-color, #D9DDCC)",
                }}
              >
                <div className="card-body p-3">
                  <div className="row g-2 align-items-center">
                    {/* Search Bar */}
                    <div className="col-12 col-md-6 col-lg-3">
                      <div className="input-group">
                        <span className="input-group-text bg-white border-end-0 text-muted">
                          <i className="bi bi-search text-primary"></i>
                        </span>
                        <input
                          type="text"
                          className="form-control border-start-0"
                          placeholder="Search variant, model, brand..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                        />
                        {searchTerm && (
                          <button
                            className="btn btn-outline-secondary border-start-0 bg-white text-muted"
                            type="button"
                            onClick={() => setSearchTerm("")}
                          >
                            <i className="bi bi-x-circle"></i>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Brand Filter */}
                    <div className="col-12 col-sm-6 col-md-3 col-lg-2">
                      <select
                        className="form-select fw-semibold"
                        style={{ borderColor: "var(--border-color, #D9DDCC)" }}
                        value={selectedBrandId}
                        onChange={(e) => handleBrandFilterChange(e.target.value)}
                      >
                        <option value="">All Brands ({brands.length})</option>
                        {brands.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Model Filter (Cascading) */}
                    <div className="col-12 col-sm-6 col-md-3 col-lg-2">
                      <select
                        className="form-select fw-semibold"
                        style={{ borderColor: "var(--border-color, #D9DDCC)" }}
                        value={selectedModelId}
                        onChange={(e) => handleModelFilterChange(e.target.value)}
                        disabled={Boolean(selectedBrandId && filteredModelsForDropdown.length === 0)}
                      >
                        <option value="">
                          {selectedBrandId
                            ? `All Models (${filteredModelsForDropdown.length})`
                            : `All Models (${models.length})`}
                        </option>
                        {filteredModelsForDropdown.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Variant Filter (Cascading after Model) */}
                    <div className="col-12 col-sm-6 col-md-3 col-lg-3">
                      <select
                        className="form-select fw-semibold"
                        style={{ borderColor: "var(--border-color, #D9DDCC)" }}
                        value={selectedVariantId}
                        onChange={(e) => setSelectedVariantId(e.target.value)}
                        disabled={Boolean(selectedModelId && filteredVariantsForDropdown.length === 0)}
                      >
                        <option value="">
                          {selectedModelId
                            ? `All Variants (${filteredVariantsForDropdown.length})`
                            : selectedBrandId
                              ? `All Variants (${filteredVariantsForDropdown.length})`
                              : `All Variants (${variants.length})`}
                        </option>
                        {filteredVariantsForDropdown.map((v) => (
                          <option key={v.id} value={v.id}>
                            {selectedModelId
                              ? v.name
                              : v.model?.name
                                ? `${v.model.name} - ${v.name}`
                                : v.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Clear / Reset Filter Button & Count Badge */}
                    <div className="col-12 col-sm-6 col-md-3 col-lg-2 d-flex align-items-center justify-content-end gap-2">
                      {(searchTerm || selectedBrandId || selectedModelId || selectedVariantId) && (
                        <button
                          type="button"
                          className="btn btn-outline-danger btn-sm w-100"
                          onClick={handleClearFilters}
                          title="Reset all filters"
                        >
                          <i className="bi bi-arrow-counterclockwise me-1"></i>
                          Reset
                        </button>
                      )}
                      <span className="badge bg-secondary-subtle text-secondary small py-2 px-2.5 flex-shrink-0">
                        {totalRecords} Variants
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* =========================================================================
            BULK ACTION FLOATING / TOP BAR (ACTIVE WHEN CHECKBOXES ARE CHECKED)
            ========================================================================= */}
              {selectedIds.length > 0 && (
                <div
                  className="alert alert-primary d-flex flex-wrap align-items-center justify-content-between p-2.5 mb-3 rounded-3 shadow-sm border border-primary animate__animated animate__fadeIn"
                  style={{
                    background: "linear-gradient(90deg, rgba(88, 99, 42, 0.12), rgba(19, 28, 39, 0.08))",
                    borderColor: "var(--primary, #58632A)",
                  }}
                >
                  <div className="d-flex align-items-center gap-2">
                    <span className="badge bg-primary fs-6 px-2.5 py-1.5">
                      <i className="bi bi-check2-circle me-1"></i>
                      {selectedIds.length} Selected
                    </span>
                    <span className="small text-dark fw-semibold d-none d-sm-inline">
                      Choose a field to bulk-apply or edit inline below, then Save:
                    </span>
                  </div>

                  {/* Bulk Field Selector, Amount Input & Save Button */}
                  <div className="d-flex flex-wrap align-items-center gap-2 mt-2 mt-md-0">
                    <select
                      className="form-select form-select-sm fw-semibold"
                      style={{ width: "175px" }}
                      value={bulkField}
                      onChange={(e) => setBulkField(e.target.value)}
                      title="Select charge field to bulk update"
                    >
                      {PRICE_FIELDS.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>

                    <div className="input-group input-group-sm" style={{ width: "175px" }}>
                      <span className="input-group-text bg-white fw-bold text-muted border-end-0">₹</span>
                      <input
                        type="number"
                        className="form-control form-control-sm font-monospace fw-bold"
                        placeholder="Enter amount"
                        value={quickAdjustValue}
                        onChange={(e) => setQuickAdjustValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleBulkUpdate();
                          }
                        }}
                        min="0"
                      />
                    </div>

                    <button
                      type="button"
                      className="btn btn-outline-primary btn-sm fw-semibold"
                      onClick={handleApplyBulkFieldLocally}
                      disabled={savingBulk || quickAdjustValue === ""}
                      title="Preview bulk value in table rows before saving"
                    >
                      Apply
                    </button>

                    <button
                      type="button"
                      className="btn btn-success btn-sm fw-bold px-3 d-flex align-items-center gap-1 shadow-sm"
                      onClick={handleBulkUpdate}
                      disabled={savingBulk}
                    >
                      {savingBulk ? (
                        <>
                          <span className="spinner-border spinner-border-sm" role="status"></span>
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <i className="bi bi-save2-fill"></i>
                          <span>Save ({selectedIds.length})</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => {
                        setSelectedIds([]);
                        setQuickAdjustValue("");
                      }}
                      title="Deselect all rows"
                    >
                      <i className="bi bi-x-lg"></i>
                    </button>
                  </div>
                </div>
              )}

              {/* =========================================================================
            BULK PRICE MANAGEMENT TABLE
            ========================================================================= */}
              <div className="card border-0 shadow-sm">
                <div className="card-header bg-white py-3 d-flex flex-wrap align-items-center justify-content-between gap-2 border-bottom">
                  <div>
                    <h5 className="card-title text-dark mb-0 fw-bold">Vehicle Variants Price Register</h5>
                    <small className="text-muted">
                      Edit CSD Price inline, click <strong>Charges</strong> on any car to edit all 11 fields cleanly, or pick a Quick Column to edit one charge down the list.
                    </small>
                  </div>

                  <div className="d-flex flex-wrap align-items-center gap-2">
                    {changedVariantsList.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-warning btn-sm fw-bold text-dark d-flex align-items-center gap-1 shadow-sm"
                        onClick={handleSaveAllChanged}
                        disabled={savingAllChanged || savingBulk}
                      >
                        {savingAllChanged ? (
                          <span className="spinner-border spinner-border-sm" role="status"></span>
                        ) : (
                          <i className="bi bi-save2-fill"></i>
                        )}
                        <span>Save All Changed ({changedVariantsList.length})</span>
                      </button>
                    )}
                  <div className="input-group input-group-sm" style={{ width: "auto" }}>
                    <span className="input-group-text bg-light text-muted fw-semibold">
                      Quick Column
                    </span>
                    <select
                      className="form-select form-select-sm fw-semibold"
                      style={{ width: "160px" }}
                      value={focusFieldKey}
                      onChange={(e) => setFocusFieldKey(e.target.value)}
                      title="Show one extra charge column inline next to CSD Price"
                    >
                      <option value="none">CSD Price Only</option>
                      {EXTRA_PRICE_FIELDS.map((f) => (
                        <option key={f.key} value={f.key}>
                          + {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {(() => {
                const activeFocusField =
                  focusFieldKey !== "none"
                    ? EXTRA_PRICE_FIELDS.find((f) => f.key === focusFieldKey) || null
                    : null;
                const csdField = PRICE_FIELDS[0];
                const tableColCount = 8 + (activeFocusField ? 1 : 0);

                return (
                  <div className="table-responsive">
                    <table className="table table-custom align-middle mb-0">
                      <thead className="table-light">
                        <tr>
                          <th style={{ width: "40px" }} className="text-center">
                            <input
                              type="checkbox"
                              className="form-check-input cursor-pointer"
                              checked={isAllCurrentSelected}
                              onChange={toggleSelectAllCurrent}
                              title="Select all on this page"
                            />
                          </th>
                          <th style={{ width: "50px" }}>No</th>
                          <th style={{ minWidth: "165px" }}>Brand &amp; Model</th>
                          <th style={{ minWidth: "155px" }}>Variant Name</th>
                          <th style={{ minWidth: "110px" }} className="text-end">
                            Prev. CSD
                          </th>
                          <th style={{ minWidth: "155px" }}>CSD Price (₹)</th>
                          {activeFocusField && (
                            <th style={{ minWidth: "155px" }}>{activeFocusField.label} (₹)</th>
                          )}
                          <th style={{ minWidth: "200px" }}>Other Charges (10)</th>
                          <th style={{ width: "165px" }} className="text-center">
                            Action
                          </th>
                        </tr>
                      </thead>

                      <tbody>
                        {loading ? (
                          <tr>
                            <td colSpan={tableColCount} className="text-center py-5 text-muted">
                              <div className="spinner-border text-primary spinner-border-sm me-2" role="status"></div>
                              Loading vehicle variants catalog...
                            </td>
                          </tr>
                        ) : paginatedVariants.length === 0 ? (
                          <tr>
                            <td colSpan={tableColCount} className="text-center py-5 text-muted">
                              <i className="bi bi-search fs-3 d-block mb-2 text-secondary"></i>
                              No variants found matching your search and filter criteria.
                            </td>
                          </tr>
                        ) : (
                          paginatedVariants.map((variant, index) => {
                            const rowNumber = (currentPage - 1) * perPage + index + 1;
                            const isSelected = selectedIds.includes(variant.id);
                            const brandTitle = variant.brand?.name || variant.brand_name || "Brand";
                            const modelTitle = variant.model?.name || variant.model_name || "Model";

                            const rowData = priceRows[variant.id] || buildRowStateFromVariant(variant);
                            const hasRowChanged = isRowDirty(variant);
                            const isExpanded = expandedVariantIds.includes(variant.id);
                            const nonZeroExtraFields = EXTRA_PRICE_FIELDS.filter(
                              (f) => toNumericAmount(rowData[f.key]) > 0
                            );

                            const hasPreviousPrice =
                              variant.previous_price !== null &&
                              variant.previous_price !== undefined &&
                              Number(variant.previous_price) > 0;

                            const isSavingThis = savingRowId === variant.id;

                            return (
                              <React.Fragment key={variant.id}>
                                <tr
                                  className={isSelected ? "table-active" : hasRowChanged ? "bg-warning-subtle" : ""}
                                  style={{ transition: "background-color 0.15s ease" }}
                                >
                                  <td className="text-center">
                                    <input
                                      type="checkbox"
                                      className="form-check-input cursor-pointer"
                                      checked={isSelected}
                                      onChange={() => toggleSelectRow(variant.id)}
                                    />
                                  </td>
                                  <td className="text-muted small">{rowNumber}</td>
                                  <td>
                                    <div className="d-flex align-items-center gap-1.5 flex-wrap">
                                      <span className="badge bg-secondary-subtle text-secondary small px-1.5 py-0.5">
                                        {brandTitle}
                                      </span>
                                      <strong className="text-dark small">{modelTitle}</strong>
                                    </div>
                                  </td>
                                  <td>
                                    <span className="text-dark fw-semibold small">{variant.name}</span>
                                    {variant.fuel_type && (
                                      <span className="badge bg-light text-muted border ms-1 extra-small">
                                        {variant.fuel_type}
                                      </span>
                                    )}
                                  </td>
                                  <td className="text-end">
                                    {hasPreviousPrice ? (
                                      <div className="text-muted fw-semibold small font-monospace">
                                        {formatCurrency(variant.previous_price)}
                                      </div>
                                    ) : (
                                      <span className="text-muted small">-</span>
                                    )}
                                  </td>

                                  <td>{renderPriceInput(variant, csdField)}</td>
                                  {activeFocusField && (
                                    <td>{renderPriceInput(variant, activeFocusField)}</td>
                                  )}
                                  <td>
                                    <button
                                      type="button"
                                      className={`btn btn-sm text-start w-100 d-flex align-items-center justify-content-between gap-2 px-2 py-1 border ${isExpanded ? "btn-primary text-white border-primary" : "btn-light text-dark"}`}
                                      onClick={() => toggleExpandedVariant(variant.id)}
                                      title="Click to edit all 11 price fields"
                                    >
                                      <div className="text-truncate" style={{ maxWidth: "180px", fontSize: "11px" }}>
                                        {nonZeroExtraFields.length === 0 ? (
                                          <span className={isExpanded ? "text-white-50" : "text-muted"}>
                                            All ₹0 • Click to edit
                                          </span>
                                        ) : (
                                          <span>
                                            <strong>{nonZeroExtraFields.length} set:</strong>{" "}
                                            {nonZeroExtraFields
                                              .slice(0, 2)
                                              .map(
                                                (f) =>
                                                  `${f.label}: ₹${toNumericAmount(rowData[f.key]).toLocaleString("en-IN")}`
                                              )
                                              .join(" • ")}
                                            {nonZeroExtraFields.length > 2
                                              ? ` +${nonZeroExtraFields.length - 2}`
                                              : ""}
                                          </span>
                                        )}
                                      </div>
                                      <i className={`bi bi-chevron-${isExpanded ? "up" : "down"} flex-shrink-0`}></i>
                                    </button>
                                  </td>

                                  <td className="text-center">
                                    <div className="d-inline-flex align-items-center gap-1">
                                      <button
                                        type="button"
                                        className={`btn btn-sm px-2 py-1 ${isExpanded ? "btn-secondary" : "btn-outline-secondary"}`}
                                        onClick={() => toggleExpandedVariant(variant.id)}
                                        title="Expand all 11 price breakdown fields"
                                      >
                                        <i className="bi bi-sliders2"></i>
                                      </button>
                                      <button
                                        type="button"
                                        className={`btn btn-sm ${hasRowChanged ? "btn-warning text-dark fw-bold" : "btn-outline-primary"} px-2.5 py-1 d-inline-flex align-items-center gap-1`}
                                        onClick={() => handleSaveSingleRow(variant)}
                                        disabled={isSavingThis || savingBulk || savingAllChanged}
                                        title="Save all breakdown prices for this variant"
                                      >
                                        {isSavingThis ? (
                                          <span className="spinner-border spinner-border-sm" role="status"></span>
                                        ) : (
                                          <>
                                            <i className="bi bi-save2"></i>
                                            <span className="small">Save</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr className="bg-light">
                                    <td colSpan={tableColCount} className="p-3 border-bottom">
                                      <div className="bg-white border rounded-3 p-3 shadow-sm">
                                        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
                                          <div>
                                            <span className="badge bg-primary-subtle text-primary me-2">
                                              {brandTitle} {modelTitle}
                                            </span>
                                            <strong className="text-dark">{variant.name}</strong>
                                            <span className="text-muted small ms-2">
                                              — Complete 11-Field Price Breakdown
                                            </span>
                                          </div>
                                          <div className="d-flex align-items-center gap-2">
                                            {hasRowChanged && (
                                              <button
                                                type="button"
                                                className="btn btn-outline-secondary btn-sm py-0 px-2"
                                                onClick={() => handleResetRow(variant)}
                                              >
                                                Reset
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              className="btn btn-success btn-sm fw-semibold px-3 d-inline-flex align-items-center gap-1"
                                              onClick={() => handleSaveSingleRow(variant)}
                                              disabled={isSavingThis || savingBulk || savingAllChanged}
                                            >
                                              <i className="bi bi-check2-circle"></i>
                                              <span>{isSavingThis ? "Saving..." : "Save Prices"}</span>
                                            </button>
                                            <button
                                              type="button"
                                              className="btn btn-light btn-sm border"
                                              onClick={() => toggleExpandedVariant(variant.id)}
                                              title="Close breakdown drawer"
                                            >
                                              <i className="bi bi-x-lg"></i>
                                            </button>
                                          </div>
                                        </div>

                                        <div className="row g-2">
                                          {PRICE_FIELDS.map((field) => (
                                            <div key={field.key} className="col-6 col-md-4 col-lg-3">
                                              <label className="form-label text-dark fw-semibold small mb-1">
                                                {field.label} (₹)
                                              </label>
                                              {renderPriceInput(variant, field, "80px")}
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })()}

              <Pagination
                currentPage={currentPage}
                lastPage={lastPage}
                total={totalRecords}
                perPage={perPage}
                onPageChange={(p) => setCurrentPage(p)}
                onPerPageChange={(newPerPage) => {
                  setPerPage(newPerPage);
                  setCurrentPage(1);
                }}
                perPageOptions={[10, 15, 25, 50, 100]}
                itemName="variants"
              />
            </div>
          </div>
        </AdminLayout>
      );
    }
