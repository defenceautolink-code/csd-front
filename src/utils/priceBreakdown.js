import api from "@/lib/axios";

export const PRICE_BREAKDOWN_FIELDS = [
  { key: "csd_price", label: "CSD Price (₹)" },
  { key: "rto", label: "RTO (₹)" },
  { key: "insurance", label: "Insurance (₹)" },
  { key: "accessories", label: "Accessories (₹)" },
  { key: "amc", label: "AMC (₹)" },
  { key: "ms_rewards", label: "MS Rewards (₹)" },
  { key: "service_charge", label: "Service Charge (₹)" },
  { key: "model_difference", label: "Model Difference (₹)" },
  { key: "transportation", label: "Transportation (₹)" },
];

export const EMPTY_PRICE_BREAKDOWN = {
  csd_price: 0,
  rto: 0,
  insurance: 0,
  accessories: 0,
  amc: 0,
  ms_rewards: 0,
  service_charge: 0,
  model_difference: 0,
  transportation: 0,
};

export function normalizePriceBreakdown(raw, fallbackTotal = 0) {
  if (!raw || typeof raw !== "object") {
    return {
      ...EMPTY_PRICE_BREAKDOWN,
      csd_price: Math.max(0, Number(fallbackTotal) || 0),
    };
  }
  const out = { ...EMPTY_PRICE_BREAKDOWN };
  PRICE_BREAKDOWN_FIELDS.forEach(({ key }) => {
    out[key] = Math.max(0, Number(raw[key]) || 0);
  });
  return out;
}

export function sumPriceBreakdown(breakdown) {
  if (!breakdown || typeof breakdown !== "object") return 0;
  return PRICE_BREAKDOWN_FIELDS.reduce(
    (sum, { key }) => sum + Math.max(0, Number(breakdown[key]) || 0),
    0
  );
}

/**
 * Parse Quotation items array into structured 9-head price breakdown.
 */
export function parseQuotationItemsToBreakdown(quote) {
  const breakdown = { ...EMPTY_PRICE_BREAKDOWN };
  const items = Array.isArray(quote?.items) ? quote.items : [];

  if (items.length === 0) {
    const total = Number(quote?.grand_total || quote?.total_amount || quote?.subtotal || 0);
    breakdown.csd_price = Math.max(0, total);
    return breakdown;
  }

  let matchedAny = false;
  items.forEach((item) => {
    const name = String(item.item_name || item.name || item.description || "").toLowerCase();
    const val = Math.max(0, Number(item.total ?? item.unit_price ?? item.amount ?? 0) || 0);

    if (name.includes("csd") || name.includes("ex-showroom") || name.includes("vehicle")) {
      breakdown.csd_price += val;
      matchedAny = true;
    } else if (name.includes("rto") || name.includes("registration") || name.includes("crtem") || name.includes("crtm")) {
      breakdown.rto += val;
      matchedAny = true;
    } else if (name.includes("insurance")) {
      breakdown.insurance += val;
      matchedAny = true;
    } else if (name.includes("accessor")) {
      breakdown.accessories += val;
      matchedAny = true;
    } else if (name.includes("amc")) {
      breakdown.amc += val;
      matchedAny = true;
    } else if (name.includes("reward")) {
      breakdown.ms_rewards += val;
      matchedAny = true;
    } else if (name.includes("service")) {
      breakdown.service_charge += val;
      matchedAny = true;
    } else if (name.includes("model diff")) {
      breakdown.model_difference += val;
      matchedAny = true;
    } else if (name.includes("transport")) {
      breakdown.transportation += val;
      matchedAny = true;
    } else if (val > 0) {
      breakdown.csd_price += val;
      matchedAny = true;
    }
  });

  if (!matchedAny || sumPriceBreakdown(breakdown) <= 0) {
    const total = Number(quote?.grand_total || quote?.total_amount || quote?.subtotal || 0);
    breakdown.csd_price = Math.max(0, total);
  }

  return breakdown;
}

export async function fetchVariantRtoRates({ variantId, modelVariant } = {}) {
  try {
    if (variantId) {
      const res = await api.get(`/variants/${variantId}`).catch(() => null);
      const v = res?.data?.data || res?.data;
      if (v) {
        return {
          gujarat_rto: Number(v.gujarat_rto ?? 0),
          bh_rto: Number(v.bh_rto ?? 0),
          crtm: Number(v.crtm ?? 0),
        };
      }
    }
    const listRes = await api.get("/variants", { params: { per_page: 200 } }).catch(() => null);
    const list = listRes?.data?.data || (Array.isArray(listRes?.data) ? listRes.data : []);
    const targetName = String(modelVariant || "").trim().toLowerCase();
    const found = list.find((v) => targetName && targetName.includes(String(v.name || "").trim().toLowerCase()));
    if (found) {
      return {
        gujarat_rto: Number(found.gujarat_rto ?? 0),
        bh_rto: Number(found.bh_rto ?? 0),
        crtm: Number(found.crtm ?? 0),
      };
    }
  } catch (e) {
    // Ignore variant lookup errors
  }
  return null;
}
