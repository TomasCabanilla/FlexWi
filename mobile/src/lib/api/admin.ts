import { api } from "./client";
import type {
  AdminDispute,
  AdminUserDetail,
  AdminUserListItem,
  AuditLogEntry,
  Paginated,
  UserRole,
  UserStatus,
} from "./types";

export interface ListUsersParams {
  q?: string;
  role?: UserRole;
  status?: UserStatus;
  limit?: number;
  cursor?: string;
}

export interface AuditLogParams {
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
  action?: string;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

export const adminApi = {
  listUsers: (params?: ListUsersParams) =>
    api.get<Paginated<AdminUserListItem>>("/admin/users", { params }).then((r) => r.data),
  getUser: (id: string) => api.get<AdminUserDetail>(`/admin/users/${id}`).then((r) => r.data),
  suspendUser: (id: string, reason: string) =>
    api
      .post<{ id: string; status: "SUSPENDED" }>(`/admin/users/${id}/suspend`, { reason })
      .then((r) => r.data),
  reactivateUser: (id: string) =>
    api.post<{ id: string; status: "ACTIVE" }>(`/admin/users/${id}/reactivate`).then((r) => r.data),
  auditLog: (params?: AuditLogParams) =>
    api.get<Paginated<AuditLogEntry>>("/admin/audit-log", { params }).then((r) => r.data),
  disputes: () => api.get<AdminDispute[]>("/admin/disputes").then((r) => r.data),
};
