import axios from "axios";
import Cookies from "js-cookie";
import { markSsoFailed, ssoFailedBefore } from "@/lib/sso";

// Re-export all types from types.ts for backward compatibility
export type {
  User,
  LoginResponse,
  TelegramAccount,
  TelegramGroup,
  ResolvedGroupResponse,
  Lead,
  LeadStatus,
  Tag,
  LeadNote,
  LeadActivity,
  FollowUp,
  Job,
  InviteResult,
  Team,
  TeamMember,
  Promotion,
  PromotionMedia,
  PromotionMediaType,
} from "@/lib/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export const api = axios.create({
  baseURL: `${API_URL}/api`,
  headers: {
    "Content-Type": "application/json",
  },
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = Cookies.get("auth_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor for error handling
// 401 handling with SSO recovery: drop the CRM token and bounce to the CRM
// root, which re-exchanges the luckyspin admin session for a fresh token.
// One round-trip only: if SSO already failed this session, go to luckyspin's
// login (the CRM has no login page of its own under the shared hosting).
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      Cookies.remove("auth_token");
      if (typeof window !== "undefined") {
        if (!ssoFailedBefore()) {
          markSsoFailed();
          window.location.href = "/";
        } else if (process.env.NEXT_PUBLIC_CRM_LOCAL_LOGIN === "1") {
          window.location.href = "/login";
        } else {
          window.location.href = "/admin/login";
        }
      }
    }
    return Promise.reject(error);
  }
);

// Types
export interface StaffMember {
  id: string;
  email: string;
  username: string;
  full_name: string;
  role: "admin" | "manager" | "staff";
  team_id: string | null;
  team_name: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  telegram_accounts?: { id: string }[];
}

// Auth API
export const authApi = {
  login: (username: string, password: string) =>
    api.post("/auth/login", { username, password }),

  logout: () => api.post("/auth/logout"),

  me: () => api.get("/auth/me"),

  status: () => api.get("/auth/status"),

  roles: () => api.get("/auth/roles"),

  // Staff management (admin only)
  listStaff: (page = 1, pageSize = 50) =>
    api.get(`/auth/staff?page=${page}&page_size=${pageSize}`),

  createStaff: (data: {
    email: string;
    username: string;
    password: string;
    full_name: string;
    role: string;
  }) => api.post("/auth/staff", data),

  updateStaff: (
    id: string,
    data: {
      full_name?: string;
      email?: string;
      username?: string;
      role?: string;
      is_active?: boolean;
      password?: string;
    }
  ) => api.patch(`/auth/staff/${id}`, data),

  deleteStaff: (id: string) => api.delete(`/auth/staff/${id}`),

  changePassword: (
    id: string,
    data: { current_password?: string; new_password: string }
  ) => api.post(`/auth/staff/${id}/change-password`, data),
};

// Telegram API
export const telegramApi = {
  listAccounts: (page = 1, pageSize = 20) =>
    api.get(`/telegram/accounts?page=${page}&page_size=${pageSize}`),

  getAccount: (id: string) => api.get(`/telegram/accounts/${id}`),

  createAccount: (data: { name: string; phone_number: string }) =>
    api.post("/telegram/accounts", data),

  updateAccount: (id: string, data: { name?: string; can_manage_groups?: boolean }) =>
    api.patch(`/telegram/accounts/${id}`, data),

  deleteAccount: (id: string) => api.delete(`/telegram/accounts/${id}`),

  sendCode: (id: string) => api.post(`/telegram/accounts/${id}/send-code`),

  verifyCode: (id: string, data: { code: string; password?: string }) =>
    api.post(`/telegram/accounts/${id}/verify`, data),

  logout: (id: string) => api.post(`/telegram/accounts/${id}/logout`),

  getContacts: (id: string) => api.post(`/telegram/accounts/${id}/contacts`),

  testConnection: (id: string) => api.post(`/telegram/accounts/${id}/test-connection`),
};

// Groups API
export const groupsApi = {
  list: (page = 1, pageSize = 20, purpose?: string) =>
    api.get(`/groups?page=${page}&page_size=${pageSize}${purpose ? `&purpose=${purpose}` : ''}`),

  previewAccountGroups: (accountId: string) =>
    api.get(`/groups/accounts/${accountId}/preview`),

  findGroups: (accountId: string, keywords: string[], limit = 20) =>
    api.post("/groups/find", { account_id: accountId, keywords, limit }),

  get: (id: string) => api.get(`/groups/${id}`),

  update: (id: string, data: { name?: string; purpose?: string; description?: string; company_owned?: boolean }) =>
    api.patch(`/groups/${id}`, data),

  delete: (id: string) => api.delete(`/groups/${id}`),

  loadFromAccount: (accountId: string) =>
    api.post(`/groups/accounts/${accountId}/load`),

  importMembers: (groupId: string, accountId?: string) =>
    api.post(`/groups/${groupId}/import`, {}, { params: accountId ? { account_id: accountId } : {} }),

  resolveByLink: (accountId: string, link: string) =>
    api.post(`/groups/resolve`, { account_id: accountId, link }),

  createGroup: (data: { account_id: string; name: string; description?: string }) =>
    api.post(`/groups/create`, data),

  addMembers: (groupId: string, leadIds: string[], accountId?: string) =>
    api.post(`/groups/${groupId}/add-members`, { lead_ids: leadIds, account_id: accountId }),

  getGroupMemberIds: (groupId: string) =>
    api.get(`/groups/${groupId}/member-ids`),

  refreshMemberCount: (groupId: string) =>
    api.post(`/groups/${groupId}/refresh-member-count`),

  refreshMemberCounts: (force = false) =>
    api.post(`/groups/refresh-member-counts`, { force }),

  refreshGroupInfo: (groupId: string) =>
    api.post(`/groups/${groupId}/refresh-info`),

  joinByLink: (accountId: string, inviteLink: string) =>
    api.post(`/groups/accounts/${accountId}/join`, { invite_link: inviteLink }),

  joinByUsername: (accountId: string, username: string) =>
    api.post(`/groups/accounts/${accountId}/join-by-username`, { username }),

  listCompanyGroups: (page = 1, pageSize = 100) =>
    api.get(`/groups/company?page=${page}&page_size=${pageSize}`),
};

// Leads API
export const leadsApi = {
  list: (params: {
    page?: number;
    page_size?: number;
    search?: string;
    status?: string;
    staff_id?: string;
    has_username?: boolean;
    has_phone?: boolean;
    source_group_id?: string;
    account_id?: string;
    exclude_group_id?: string;
  } = {}) => {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) searchParams.set(key, String(value));
    });
    return api.get(`/leads?${searchParams.toString()}`);
  },

  get: (id: string) => api.get(`/leads/${id}`),

  updateStatus: (id: string, status: string) =>
    api.patch(`/leads/${id}/status`, { status }),

  assign: (id: string, staffId: string) =>
    api.patch(`/leads/${id}/assign`, { staff_id: staffId }),

  addNote: (id: string, content: string) =>
    api.post(`/leads/${id}/notes`, { content }),

  getActivities: (id: string) => api.get(`/leads/${id}/activities`),

  getTags: () => api.get(`/leads/tags`),

  createTag: (name: string, color: string, description?: string) =>
    api.post(`/leads/tags?name=${name}&color=${color}&description=${description || ''}`),

  getFollowUps: (params: { status?: string; upcoming?: boolean } = {}) => {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) searchParams.set(key, String(value));
    });
    return api.get(`/leads/follow-ups?${searchParams.toString()}`);
  },

  createFollowUp: (data: { lead_id: string; scheduled_at: string; reason: string }) =>
    api.post(`/leads/follow-ups`, data),

  updateFollowUp: (id: string, data: { status?: string; notes?: string }) =>
    api.patch(`/leads/follow-ups/${id}`, data),

  bulkAddContacts: (leadIds: string[], accountId?: string) =>
    api.post("/contacts/leads/bulk-add", { lead_ids: leadIds, account_id: accountId }),

  cleanupInvalidLeads: (mode: "delete" | "archive" = "delete") =>
    api.post("/leads/cleanup-invalid", null, { params: { mode } }),

  exportLeads: (params: {
    search?: string;
    status?: string;
    has_username?: boolean;
    has_phone?: boolean;
    telegram_filter?: string;
    source_group_id?: string;
    account_id?: string;
    exclude_group_id?: string;
  } = {}) => {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) searchParams.set(key, String(value));
    });
    const queryString = searchParams.toString();
    return api.get(`/leads/export${queryString ? `?${queryString}` : ""}`, { responseType: "arraybuffer" });
  },
};

// Contacts API
export const contactsApi = {
  addContact: (leadId: string) =>
    api.post(`/contacts/leads/${leadId}/add`),

  inviteToGroup: (leadId: string, groupId: string) =>
    api.post(`/contacts/leads/${leadId}/invite/${groupId}`),

  bulkAddContacts: (leadIds: string[]) =>
    api.post(`/contacts/leads/bulk-add`, leadIds),
};

// Jobs API
export const jobsApi = {
  list: (params: { page?: number; page_size?: number; status?: string } = {}) => {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) searchParams.set(key, String(value));
    });
    return api.get(`/jobs?${searchParams.toString()}`);
  },

  get: (id: string) => api.get(`/jobs/${id}`),

  pause: (id: string) => api.post(`/jobs/${id}/pause`),

  resume: (id: string) => api.post(`/jobs/${id}/resume`),

  stop: (id: string) => api.post(`/jobs/${id}/stop`),
};


// Teams API
export const teamsApi = {
  list: () => api.get("/teams"),

  create: (data: { name: string; description?: string }) =>
    api.post("/teams", data),

  update: (id: string, data: { name?: string; description?: string }) =>
    api.patch(`/teams/${id}`, data),

  delete: (id: string) => api.delete(`/teams/${id}`),

  assignStaff: (teamId: string, staffId: string) =>
    api.post(`/teams/${teamId}/assign/${staffId}`),

  unassignStaff: (teamId: string, staffId: string) =>
    api.post(`/teams/${teamId}/unassign/${staffId}`),
};

// Promotions API
export const promotionsApi = {
  list: () => api.get("/promotions"),

  get: (id: string) => api.get(`/promotions/${id}`),

  // multipart: creates with optional media files
  create: (data: { name: string; caption: string; files: File[] }) => {
    const fd = new FormData();
    fd.append("name", data.name);
    fd.append("caption", data.caption || "");
    data.files.forEach((f) => fd.append("media", f));
    return api.post("/promotions", fd, { headers: { "Content-Type": "multipart/form-data" } });
  },

  update: (id: string, data: { name?: string; caption?: string }) => {
    const fd = new FormData();
    if (data.name !== undefined) fd.append("name", data.name);
    if (data.caption !== undefined) fd.append("caption", data.caption);
    return api.patch(`/promotions/${id}`, fd, { headers: { "Content-Type": "multipart/form-data" } });
  },

  delete: (id: string) => api.delete(`/promotions/${id}`),

  deleteMedia: (id: string, mediaId: string) =>
    api.delete(`/promotions/${id}/media/${mediaId}`),

  addMedia: (id: string, files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("media", f));
    return api.post(`/promotions/${id}/media`, fd, { headers: { "Content-Type": "multipart/form-data" } });
  },

  send: (id: string, data: { lead_ids: string[]; telegram_account_id: string }) =>
    api.post(`/promotions/${id}/send`, data),
};

export const analyticsApi = {
  dashboard: () => api.get("/analytics/dashboard"),
  staffPerformance: () => api.get("/analytics/staff-performance"),
  jobsSummary: () => api.get("/analytics/jobs-summary"),
};
