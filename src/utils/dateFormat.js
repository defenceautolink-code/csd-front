/**
 * Format a date string (YYYY-MM-DD, ISO timestamp) or Date object as DD/MM/YYYY.
 */
export function formatDateDDMMYYYY(value, fallback = "-") {
  if (!value) return fallback;

  const str = String(value).trim();
  const isoDateMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDateMatch) {
    const [, year, month, day] = isoDateMatch;
    return `${day}/${month}/${year}`;
  }

  const dmyMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmyMatch) {
    return str;
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return fallback;

  const day = String(parsed.getDate()).padStart(2, "0");
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Return today's local date as YYYY-MM-DD.
 */
export function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
