import api from "@/lib/axios";
import { normalizeRole } from "@/utils/auth";

/**
 * Unified User & Team API Service
 */
export const userApi = {
  getUsers: async (params = {}) => {
    const response = await api.get("/users", { params });
    return response.data;
  },

  getSuperAdmins: async () => {
    const response = await api.get("/users", { params: { per_page: 500 } });
    const list = response.data?.data || response.data?.users || (Array.isArray(response.data) ? response.data : []);
    return list.filter((u) => {
      const r = normalizeRole(u?.role);
      return r === "super_admin" || r === "admin";
    });
  },

  getUser: async (id) => {
    const response = await api.get(`/users/${id}`);
    return response.data;
  },

  createUser: async (formData) => {
    const response = await api.post("/users", formData);
    return response.data;
  },

  updateUser: async (id, formData) => {
    if (formData instanceof FormData) {
      const response = await api.post(`/users/${id}`, formData);
      return response.data;
    }
    const response = await api.put(`/users/${id}`, formData);
    return response.data;
  },

  deleteUser: async (id) => {
    const response = await api.delete(`/users/${id}`);
    return response.data;
  },

  updateProfile: async (id, data) => {
    try {
      const response = await api.put(`/users/${id}`, data);
      return response.data;
    } catch (err) {
      try {
        const response = await api.put("/auth/profile", data);
        return response.data;
      } catch (_) {
        throw err;
      }
    }
  },

  changePassword: async (payload) => {
    try {
      const response = await api.post("/auth/change-password", payload);
      return response.data;
    } catch (err) {
      if (payload.userId || payload.user_id) {
        const uid = payload.userId || payload.user_id;
        try {
          const response = await api.post(`/users/${uid}/change-password`, payload);
          return response.data;
        } catch (_) {}
      }
      throw err;
    }
  },
};

export default userApi;
