/**
 * In-memory client authentication cache for instant client-side route transitions
 */
let clientAuthCached = null;

export function getClientAuthCache() {
  return clientAuthCached;
}

export function setClientAuthCache(token, user) {
  clientAuthCached = { token, user };
}

export const SESSION_MAX_AGE_MS = null; // No automatic expiration

export function isSessionExpired() {
  // Session does not expire automatically after 24 hours
  return false;
}

export function getRemainingSessionTimeMs() {
  return Number.MAX_SAFE_INTEGER;
}

export function clearAuthSession() {
  clientAuthCached = null;
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem("auth_token");
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem("auth_login_time");
    document.cookie = "auth_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax";
  } catch (error) {
    console.error("Error clearing auth session:", error);
  }
}

export function setAuthSession(token, user) {
  if (typeof window === "undefined") return;
  try {
    const userObj = typeof user === "string" ? JSON.parse(user) : user;
    const nowStr = Date.now().toString();
    localStorage.setItem("auth_token", token);
    localStorage.setItem("user", JSON.stringify(userObj));
    localStorage.setItem("auth_login_time", nowStr);
    clientAuthCached = { token, user: userObj };
    // Cookie persists for 1 year (31536000 seconds)
    document.cookie = `auth_token=${encodeURIComponent(token)}; path=/; max-age=31536000; SameSite=Lax`;
    document.cookie = `token=${encodeURIComponent(token)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch (error) {
    console.error("Error setting auth session:", error);
  }
}

/**
 * Get the currently logged-in user object from localStorage
 * @returns {Object|null}
 */
export function getAuthenticatedUser() {
  if (typeof window === "undefined") return null;
  try {
    const userStr = localStorage.getItem("user");
    if (!userStr) return null;
    return JSON.parse(userStr);
  } catch (error) {
    console.error("Error reading authenticated user from localStorage:", error);
    return null;
  }
}

/**
 * Get the current auth token
 * @returns {string|null}
 */
export function getAuthToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("auth_token") || localStorage.getItem("token");
}

/**
 * Check if the current session is authenticated
 * @returns {boolean}
 */
export function isAuthenticated() {
  return !!getAuthToken();
}

/**
 * Normalize role string for reliable comparison
 * e.g. "Super Admin" -> "super_admin", "Sales Executive" -> "sales_executive"
 * @param {string} role
 * @returns {string}
 */
export function normalizeRole(role) {
  if (!role) return "";
  const roleStr = typeof role === "object" ? (role?.name || role?.title || role?.slug || role?.role || "") : role;
  return String(roleStr)
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

/**
 * Format role name for user-facing display (maps legacy "Receptionist" -> "Backoffice")
 * @param {string|Object} role
 * @returns {string}
 */
export function formatRoleDisplayName(role) {
  const roleStr = typeof role === "object" ? (role?.title || role?.name || role?.slug || role?.role || "") : (role || "");
  const norm = normalizeRole(roleStr);
  if (norm === "receptionist" || norm === "backoffice") return "Backoffice";
  return roleStr || "Super Admin";
}

/**
 * Check if the authenticated user has one of the specified roles
 * Example: hasRole('admin') or hasRole(['admin', 'manager'])
 *
 * @param {string|string[]} roles - Single role string or array of allowed roles
 * @param {Object} [customUser] - Optional user object to test against
 * @returns {boolean}
 */
export function hasRole(roles, customUser = null) {
  const user = customUser || getAuthenticatedUser();
  if (!user || !user.role) return false;

  const currentRole = normalizeRole(user.role);

  // Normalize allowed roles
  const allowedRoles = (Array.isArray(roles) ? roles : [roles]).map(normalizeRole);

  // Super admin matches 'admin' or 'super_admin'
  const isMatch = allowedRoles.some((role) => {
    if (role === "admin" && (currentRole === "super_admin" || currentRole === "admin")) return true;
    if (role === "manager" && (currentRole === "sales_manager" || currentRole === "manager")) return true;
    if (role === "sales_executive" && (currentRole === "sales_executive" || currentRole === "sales" || currentRole === "executive")) return true;
    return currentRole === role;
  });

  return isMatch;
}

/**
 * Role to Permissions Mapping
 */
const ROLE_PERMISSIONS = {
  super_admin: [
    "dashboard.view",
    "lead.view_all",
    "lead.view_assigned",
    "lead.create",
    "lead.edit",
    "lead.delete",
    "lead.assign",
    "lead.status",
    "lead.priority",
    "lead.followup",
    "lead.send_quotation",
    "lead.send_wishes",
    "lead.import",
    "lead.export",
    "lead.export_selected",
    "lead.bulk_status",
    "lead.bulk_assign",
    "lead.bulk_priority",
    "lead.bulk_delete",
    "followup.export",
    "followup.call_now",
    "followup.send_quotation",
    "followup.log_call",
    "call_recording.view",
    "user.view",
    "user.create",
    "user.edit",
    "user.delete",
    "user.export",
    "user.manage",
    "quotation.view",
    "quotation.create",
    "quotation.edit",
    "quotation.delete",
    "quotation.send",
    "quotation.auto_fill",
    "quotation.print_pdf",
    "quotation.email",
    "quotation.reset",
    "quotation.saved_view",
    "calculator.use",
    "price.export",
    "price.update",
    "reports.view",
    "reports.export_pdf",
    "reports.export_csv",
    "brand.create",
    "brand.edit",
    "brand.delete",
    "brand.export",
    "model.create",
    "model.edit",
    "model.delete",
    "model.export",
    "variant.create",
    "variant.edit",
    "variant.delete",
    "variant.export",
    "lead_source.manage",
    "lead_status.manage",
    "settings.manage",
    "website.blogs",
    "website.contacts",
    "support.view",
    "invoice.generate",
    "invoice.view",
    "invoice.export",
    "insurance.reminder",
  ],
  sales_manager: [
    "dashboard.view",
    "lead.view_all",
    "lead.view_assigned",
    "lead.create",
    "lead.edit",
    "lead.assign",
    "lead.status",
    "lead.priority",
    "lead.import",
    "lead.followup",
    "lead.send_quotation",
    "lead.send_wishes",
    "lead.bulk_status",
    "lead.bulk_assign",
    "lead.bulk_priority",
    "followup.call_now",
    "followup.send_quotation",
    "followup.log_call",
    "call_recording.view",
    "user.view",
    "user.create",
    "user.edit",
    "user.export",
    "quotation.view",
    "quotation.create",
    "quotation.edit",
    "quotation.send",
    "quotation.auto_fill",
    "quotation.print_pdf",
    "quotation.email",
    "quotation.reset",
    "quotation.saved_view",
    "calculator.use",
    "price.update",
    "price.export",
    "reports.view",
    "reports.export_pdf",
    "reports.export_csv",
    "brand.create",
    "brand.edit",
    "brand.delete",
    "brand.export",
    "model.create",
    "model.edit",
    "model.delete",
    "model.export",
    "variant.create",
    "variant.edit",
    "variant.delete",
    "variant.export",
    "lead_source.manage",
    "support.view",
    "invoice.generate",
    "invoice.view",
    "invoice.export",
    "insurance.reminder",
  ],
  sales_executive: [
    "dashboard.view",
    "lead.view_assigned",
    "lead.view_all",
    "lead.create",
    "lead.edit",
    "lead.edit_assigned",
    "lead.status",
    "lead.priority",
    "lead.followup",
    "lead.send_quotation",
    "lead.send_wishes",
    "lead.bulk_status",
    "followup.call_now",
    "followup.send_quotation",
    "followup.log_call",
    "call_recording.view",
    "quotation.view",
    "quotation.create",
    "quotation.edit_assigned",
    "quotation.send",
    "quotation.auto_fill",
    "quotation.email",
    "quotation.reset",
    "quotation.saved_view",
    "calculator.use",
    "brand.export",
    "model.export",
    "variant.edit",
    "variant.delete",
    "variant.export",
    "support.view",
    "insurance.reminder",
  ],
  receptionist: [
    "dashboard.view",
    "lead.view_all",
    "lead.view_assigned",
    "lead.create",
    "lead.edit",
    "lead.assign",
    "lead.status",
    "lead.priority",
    "lead.followup",
    "lead.send_quotation",
    "lead.send_wishes",
    "lead.bulk_status",
    "lead.bulk_assign",
    "lead.bulk_priority",
    "followup.call_now",
    "followup.send_quotation",
    "followup.log_call",
    "call_recording.view",
    "calculator.use",
    "quotation.view",
    "quotation.create",
    "quotation.auto_fill",
    "quotation.send",
    "quotation.print_pdf",
    "quotation.export_pdf",
    "quotation.email",
    "quotation.reset",
    "brand.create",
    "brand.edit",
    "brand.delete",
    "brand.export",
    "model.create",
    "model.edit",
    "model.delete",
    "model.export",
    "variant.create",
    "variant.edit",
    "variant.delete",
    "variant.export",
    "support.view",
    "invoice.generate",
    "invoice.view",
    "insurance.reminder",
    "lead_source.manage",
    "price.update",
    "website.blogs",
    "website.contacts",
  ],
  accountant: [
    "dashboard.view",
    "lead.view_all",
    "lead.view_assigned",
    "reports.view",
    "reports.export_pdf",
    "reports.export_csv",
    "price.update",
    "invoice.generate",
    "invoice.view",
    "invoice.export",
  ],
};
ROLE_PERMISSIONS.backoffice = ROLE_PERMISSIONS.receptionist;

/**
 * Check if the authenticated user has a specific permission
 * Example: hasPermission('lead.assign')
 *
 * @param {string} permission - Permission key
 * @param {Object} [customUser] - Optional user object to test against
 * @returns {boolean}
 */
export function hasPermission(permission, customUser = undefined) {
  const user = customUser !== undefined ? customUser : getAuthenticatedUser();
  if (!user || !user.role) return false;

  const currentRole = normalizeRole(user.role);

  // Fallback for aliases
  let roleKey = currentRole;
  if (roleKey === "admin") roleKey = "super_admin";
  if (roleKey === "manager") roleKey = "sales_manager";
  if (roleKey === "executive" || roleKey === "sales") roleKey = "sales_executive";
  if (roleKey === "backoffice") roleKey = "receptionist";

  if (roleKey === "super_admin") return true;

  const permissions = ROLE_PERMISSIONS[roleKey] || [];

  // Direct check
  if (permissions.includes(permission)) return true;

  // General edit permission satisfies edit_assigned for managers/admins
  if (permission === "lead.edit_assigned" && permissions.includes("lead.edit")) return true;
  if (permission === "lead.view_assigned" && permissions.includes("lead.view_all")) return true;

  return false;
}

export function hasAnyPermission(permissions, customUser = undefined) {
  return permissions.some((permission) => hasPermission(permission, customUser));
}

/**
 * Get the dedicated dashboard path based on user role
 * @param {string|Object} role
 * @returns {string}
 */
export function getRoleDashboardPath(role) {
  const roleName = typeof role === "object" ? (role?.name || role?.title || "") : (role || "");
  const r = normalizeRole(roleName);
  if (r === "sales_manager" || r === "manager") return "/sales-manager/dashboard";
  if (r === "sales_executive" || r === "executive" || r === "sales") return "/sales-executive/dashboard";
  if (r === "receptionist" || r === "backoffice") return "/receptionist/dashboard";
  if (r === "accountant") return "/accountant/dashboard";
  return "/admin/dashboard";
}

export function canAccessAdminPath(pathname, customUser = undefined) {
  const user = customUser !== undefined ? customUser : getAuthenticatedUser();
  if (!user || !user.role) return false;

  // Universal access: All authenticated roles (Admin, Sales Manager, Sales Executive, Accountant, Backoffice) can access their profile page
  if (pathname === "/admin/profile" || pathname.startsWith("/admin/profile/")) {
    return true;
  }

  const currentRole = normalizeRole(user.role);

  // Determine prefix role requirement and normalize to /admin/*
  let normalizedPath = pathname;
  let requiredPrefixRole = null;

  if (pathname.startsWith("/sales-manager")) {
    requiredPrefixRole = "sales_manager";
    normalizedPath = pathname.replace("/sales-manager", "/admin");
  } else if (pathname.startsWith("/sales-executive")) {
    requiredPrefixRole = "sales_executive";
    if (pathname === "/sales-executive/leads" || pathname.startsWith("/sales-executive/leads/")) {
      return hasPermission("lead.view_assigned", user) || hasPermission("lead.view_all", user);
    }
    normalizedPath = pathname.replace("/sales-executive", "/admin");
  } else if (pathname.startsWith("/receptionist")) {
    requiredPrefixRole = "receptionist";
    normalizedPath = pathname.replace("/receptionist", "/admin");
  } else if (pathname.startsWith("/accountant")) {
    requiredPrefixRole = "accountant";
    normalizedPath = pathname.replace("/accountant", "/admin");
  } else if (pathname.startsWith("/admin")) {
    requiredPrefixRole = "super_admin";
  }

  // Strict role prefix check
  if (requiredPrefixRole) {
    if (requiredPrefixRole === "sales_manager" && currentRole !== "sales_manager" && currentRole !== "manager") return false;
    if (requiredPrefixRole === "sales_executive" && currentRole !== "sales_executive" && currentRole !== "executive" && currentRole !== "sales") return false;
    if (requiredPrefixRole === "receptionist" && currentRole !== "receptionist" && currentRole !== "backoffice") return false;
    if (requiredPrefixRole === "accountant" && currentRole !== "accountant") return false;
    if (requiredPrefixRole === "super_admin" && currentRole !== "super_admin" && currentRole !== "admin") {
      // Allow authorized staff roles to access shared admin module routes if they have the module permission
      const isSharedAdminRoute =
        pathname === "/admin/leads" ||
        pathname.startsWith("/admin/leads/") ||
        pathname === "/admin/lead-dates" ||
        pathname.startsWith("/admin/lead-dates/") ||
        pathname === "/admin/follow-up" ||
        pathname.startsWith("/admin/follow-up/") ||
        pathname === "/admin/deals" ||
        pathname.startsWith("/admin/deals/") ||
        pathname === "/admin/pipeline" ||
        pathname.startsWith("/admin/pipeline/") ||
        pathname === "/admin/quotation" ||
        pathname.startsWith("/admin/quotation/") ||
        pathname === "/admin/insurance" ||
        pathname.startsWith("/admin/insurance/");

      if (!isSharedAdminRoute) {
        return false;
      }
    }
  }

  if (
    !normalizedPath ||
    normalizedPath === "/admin" ||
    normalizedPath === "/admin/dashboard"
  ) {
    return hasPermission("dashboard.view", user);
  }

  if (normalizedPath === "/admin/quotation" || normalizedPath.startsWith("/admin/quotation/")) {
    return hasPermission("quotation.view", user) || hasPermission("calculator.use", user);
  }

  const isAdminRole = currentRole === "super_admin" || currentRole === "admin";
  const isManagerRole = currentRole === "sales_manager" || currentRole === "manager";
  const isExecutiveRole = currentRole === "sales_executive" || currentRole === "executive" || currentRole === "sales";
  const isBackofficeRole = currentRole === "receptionist" || currentRole === "backoffice";
  const isAccountantRole = currentRole === "accountant";

  // Task 10: KM Travel Logs -> list for Admin, Sales Manager, Sales Executive; detail page for Admin & Sales Manager
  if (normalizedPath === "/admin/km-logs") {
    return isAdminRole || isManagerRole || isExecutiveRole;
  }
  if (normalizedPath.startsWith("/admin/km-logs/")) {
    return isAdminRole || isManagerRole;
  }

  // Task 4: Generate Invoice -> Admin, Sales Manager, Sales Executive, Backoffice, Accountant
  if (normalizedPath === "/admin/invoice" || normalizedPath.startsWith("/admin/invoice/")) {
    return isAdminRole || isManagerRole || isExecutiveRole || isBackofficeRole || isAccountantRole;
  }

  // Dedicated 2-tier Approval Pages
  if (normalizedPath === "/admin/price-approvals" || normalizedPath.startsWith("/admin/price-approvals/")) {
    return isAdminRole || isManagerRole;
  }
  if (normalizedPath === "/admin/invoice-approvals" || normalizedPath.startsWith("/admin/invoice-approvals/")) {
    return isAdminRole || isAccountantRole;
  }

  // Task 6: Insurance Reminders, Insurance Records -> only Admin, Sales Manager, Backoffice
  if (
    normalizedPath === "/admin/insurance" ||
    normalizedPath.startsWith("/admin/insurance/") ||
    normalizedPath === "/admin/insurance-reminders" ||
    normalizedPath.startsWith("/admin/insurance-reminders/") ||
    normalizedPath === "/admin/insurance-records" ||
    normalizedPath.startsWith("/admin/insurance-records/")
  ) {
    if (!isAdminRole && !isManagerRole && !isBackofficeRole) return false;
  }

  // Task 7: User & Team Master -> only Admin
  if (normalizedPath === "/admin/users" || normalizedPath.startsWith("/admin/users/")) {
    if (!isAdminRole) return false;
  }

  // Task 8: Expense Details (Add Expense Entry) -> Admin, Backoffice, Accountant (removed for Sales Manager)
  if (normalizedPath === "/admin/expense-detail" || normalizedPath.startsWith("/admin/expense-detail/")) {
    return isAdminRole || isBackofficeRole || isAccountantRole;
  }

  // Task 9: Insurance Companies, Lead Source, Update Price, Brand, Model, Variant -> only Admin, Backoffice
  if (
    normalizedPath === "/admin/insurance-companies" ||
    normalizedPath.startsWith("/admin/insurance-companies/") ||
    normalizedPath === "/admin/lead-source" ||
    normalizedPath.startsWith("/admin/lead-source/") ||
    normalizedPath === "/admin/update-price" ||
    normalizedPath.startsWith("/admin/update-price/") ||
    normalizedPath === "/admin/brand" ||
    normalizedPath.startsWith("/admin/brand/") ||
    normalizedPath === "/admin/model" ||
    normalizedPath.startsWith("/admin/model/") ||
    normalizedPath === "/admin/variant" ||
    normalizedPath.startsWith("/admin/variant/")
  ) {
    return isAdminRole || isBackofficeRole;
  }

  const requiredPermission = [
    ["/admin/leads", "lead.view_assigned"],
    ["/admin/pipeline", "lead.view_all"],
    ["/admin/deals", "lead.view_assigned"],
    ["/admin/insurance", "insurance.reminder"],
    ["/admin/insurance-reminders", "insurance.reminder"],
    ["/admin/insurance-records", "insurance.reminder"],
    ["/admin/insurance-companies", "insurance.reminder"],
    ["/admin/follow-up", "followup.call_now"],
    ["/admin/call-recordings", "call_recording.view"],
    ["/admin/users", "user.view"],
    ["/admin/reports", "reports.view"],
    ["/admin/brand", "brand.export"],
    ["/admin/model", "model.export"],
    ["/admin/variant", "variant.export"],
    ["/admin/update-price", "price.update"],
    ["/admin/invoice", "invoice.view"],
    ["/admin/expense-master", "reports.view"],
    ["/admin/expense-detail", "reports.view"],
    ["/admin/lead-source", "lead_source.manage"],
    ["/admin/lead-status", "lead_status.manage"],
    ["/admin/blogs", "website.blogs"],
    ["/admin/contacts", "website.contacts"],
    ["/admin/crm", "settings.manage"],
    ["/admin/settings", "settings.manage"],
  ].find(([path]) => normalizedPath === path || normalizedPath.startsWith(`${path}/`));

  return requiredPermission ? hasPermission(requiredPermission[1], user) : true;
}

/**
 * Return formatted badge class for user role
 * @param {string} role
 * @returns {string}
 */
export function getRoleBadgeClass(role) {
  const r = normalizeRole(role);
  switch (r) {
    case "super_admin":
    case "admin":
      return "bg-danger-subtle text-danger";
    case "sales_manager":
    case "manager":
      return "bg-warning-subtle text-warning";
    case "sales_executive":
    case "sales":
      return "bg-primary-subtle text-primary";
    case "receptionist":
    case "backoffice":
      return "bg-info-subtle text-info";
    case "accountant":
      return "bg-secondary-subtle text-white";
    default:
      return "bg-secondary-subtle text-muted";
  }
}
