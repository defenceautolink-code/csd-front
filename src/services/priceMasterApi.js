import api from "@/lib/axios";

/**
 * Vehicle Price Master & Calculator API Service
 * Base: /api/price-master
 */
export const priceMasterApi = {
  /**
   * GET /api/price-master
   * Returns selected variant, live calculated breakdown, recent revisions, and master brand/model tree
   */
  getPriceMasterData: async (params = {}) => {
    const response = await api.get("/price-master", { params });
    return response.data;
  },

  /**
   * POST /api/price-master/calculate-on-road
   * Recalculates on-road price in real time as user types in inputs
   */
  calculateOnRoad: async (payload) => {
    const response = await api.post("/price-master/calculate-on-road", payload);
    return response.data;
  },

  /**
   * POST /api/price-master/update-price
   * Updates base rates, recalculates on-road total, and creates price revision log
   */
  updatePrice: async (payload) => {
    const response = await api.post("/price-master/update-price", payload);
    return response.data;
  },

  /**
   * GET /api/price-master/variant/{id}
   */
  getVariantPrice: async (variantId) => {
    const response = await api.get(`/price-master/variant/${variantId}`);
    return response.data;
  },

  /**
   * GET /api/price-master/revisions
   * Supports pagination: page, per_page
   */
  getRevisions: async (params = {}) => {
    const response = await api.get("/price-master/revisions", { params });
    return response.data;
  },

  /**
   * POST /api/price-master/send-quotation
   */
  sendQuotation: async (payload = {}) => {
    const response = await api.post("/price-master/send-quotation", payload);
    return response.data;
  },

  /**
   * GET /api/price-master/export
   */
  exportPriceMaster: async (params = {}) => {
    const response = await api.get("/price-master/export", {
      params,
      responseType: "blob",
    });
    return response.data;
  },

  /**
   * GET /api/variants
   * Fetches variants list with optional brand_id, model_id, search, per_page.
   * Includes graceful fallback to /api/price-master if /variants endpoint fails.
   */
  getVariants: async (params = {}) => {
    try {
      const response = await api.get("/variants", { params });
      return response.data;
    } catch (err) {
      console.warn("[priceMasterApi] /variants failed, attempting fallback to /price-master...", err?.message);
      try {
        const pmRes = await api.get("/price-master");
        const brandsMaster = pmRes.data?.data?.brands_master || [];
        const extractedVariants = [];
        brandsMaster.forEach((b) => {
          (b.models || []).forEach((m) => {
            (m.variants || []).forEach((v) => {
              extractedVariants.push({
                ...v,
                brand_id: b.id,
                model_id: m.id,
                brand: { id: b.id, name: b.name },
                model: { id: m.id, name: m.name },
              });
            });
          });
        });

        if (extractedVariants.length > 0) {
          return {
            status: true,
            message: "Variants loaded via price-master fallback",
            data: extractedVariants,
          };
        }
      } catch (fallbackErr) {
        console.error("[priceMasterApi] Price master fallback also failed:", fallbackErr);
      }
      throw err;
    }
  },

  /**
   * POST /api/variants/bulk-update-prices
   * Bulk updates multiple variant prices with resilient fallback
   */
  bulkUpdatePrices: async (payload) => {
    try {
      const response = await api.post("/variants/bulk-update-prices", payload);
      return response.data;
    } catch (err) {
      // Graceful fallback if backend bulk endpoint is not yet live:
      // Loop through and update individual variants via PUT /variants/:id
      if (err.response?.status === 404 && Array.isArray(payload?.variants)) {
        console.warn("[priceMasterApi] Bulk endpoint not found (404), falling back to individual PUTs...");
        await Promise.all(
          payload.variants.map((v) =>
            api.put(`/variants/${v.id}`, {
              price: v.revised_price ?? v.csd_price ?? 0,
              ex_showroom_price: v.revised_price ?? v.csd_price ?? 0,
              gujarat_rto: v.gujarat_rto ?? 0,
              bh_rto: v.bh_rto ?? 0,
              crtm: v.crtm ?? 0,
              insurance: v.insurance ?? 0,
              accessories: v.accessories ?? 0,
              amc: v.amc ?? 0,
              ms_rewards: v.ms_rewards ?? 0,
              service_charge: v.service_charge ?? 0,
              model_difference: v.model_difference ?? 0,
              transportation: v.transportation ?? 0,
            })
          )
        );
        return {
          status: true,
          message: `${payload.variants.length} Variant prices updated successfully!`,
          updated_count: payload.variants.length,
        };
      }
      throw err;
    }
  },

  /**
   * Update Single Variant Price & Breakdown Charges
   * Uses POST /api/variants/bulk-update-prices for 1 variant so previous_price is automatically updated by backend.
   * Gracefully falls back to PUT /api/variants/:id (with status) if needed.
   */
  updateSingleVariantPrice: async (variantId, priceOrBreakdown, additionalData = {}) => {
    const isObj = typeof priceOrBreakdown === "object" && priceOrBreakdown !== null;
    const itemPayload = isObj
      ? {
          id: Number(variantId),
          revised_price: Number(priceOrBreakdown.revised_price ?? priceOrBreakdown.csd_price ?? 0),
          gujarat_rto: Number(priceOrBreakdown.gujarat_rto ?? 0),
          bh_rto: Number(priceOrBreakdown.bh_rto ?? 0),
          crtm: Number(priceOrBreakdown.crtm ?? 0),
          insurance: Number(priceOrBreakdown.insurance ?? 0),
          accessories: Number(priceOrBreakdown.accessories ?? 0),
          amc: Number(priceOrBreakdown.amc ?? 0),
          ms_rewards: Number(priceOrBreakdown.ms_rewards ?? 0),
          service_charge: Number(priceOrBreakdown.service_charge ?? 0),
          model_difference: Number(priceOrBreakdown.model_difference ?? 0),
          transportation: Number(priceOrBreakdown.transportation ?? 0),
        }
      : {
          id: Number(variantId),
          revised_price: Number(priceOrBreakdown),
        };

    try {
      const response = await api.post("/variants/bulk-update-prices", {
        variants: [itemPayload],
      });
      return response.data;
    } catch (bulkErr) {
      const payload = {
        ...additionalData,
        status: additionalData.status || "Active",
        price: itemPayload.revised_price,
        ex_showroom_price: itemPayload.revised_price,
        ...(isObj
          ? {
              gujarat_rto: itemPayload.gujarat_rto,
              bh_rto: itemPayload.bh_rto,
              crtm: itemPayload.crtm,
              insurance: itemPayload.insurance,
              accessories: itemPayload.accessories,
              amc: itemPayload.amc,
              ms_rewards: itemPayload.ms_rewards,
              service_charge: itemPayload.service_charge,
              model_difference: itemPayload.model_difference,
              transportation: itemPayload.transportation,
            }
          : {}),
      };
      const response = await api.put(`/variants/${variantId}`, payload);
      return response.data;
    }
  },
};

export default priceMasterApi;
