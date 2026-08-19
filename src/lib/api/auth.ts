import { api } from "./client";
import type { MeResponse, PublicUser, TokenPair } from "./types";

export interface RegisterInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  dni?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export const authApi = {
  register: (input: RegisterInput) =>
    api.post<{ message: string }>("/auth/register", input).then((r) => r.data),

  login: (input: LoginInput) => api.post<TokenPair>("/auth/login", input).then((r) => r.data),

  refresh: (refreshToken: string) =>
    api.post<TokenPair>("/auth/refresh", { refreshToken }).then((r) => r.data),

  logout: (refreshToken: string, allDevices = false) =>
    api.post<void>("/auth/logout", { refreshToken, allDevices }),

  verifyEmail: (token: string) =>
    api.post<{ message: string }>("/auth/verify-email", { token }).then((r) => r.data),

  requestPasswordReset: (email: string) =>
    api.post<{ message: string }>("/auth/request-password-reset", { email }).then((r) => r.data),

  resetPassword: (token: string, newPassword: string) =>
    api
      .post<{ message: string }>("/auth/reset-password", { token, newPassword })
      .then((r) => r.data),

  me: () => api.get<PublicUser>("/auth/me").then((r) => r.data),
};

export const usersApi = {
  me: () => api.get<MeResponse>("/users/me").then((r) => r.data),

  requestRole: (role: "PROFESSIONAL" | "OWNER") =>
    api.post<{ role: string; status: string }>("/users/me/roles", { role }).then((r) => r.data),

  setActiveRole: (role: "CLIENT" | "PROFESSIONAL" | "OWNER") =>
    api.post<{ activeRole: string }>("/users/me/active-role", { role }).then((r) => r.data),

  updateClientProfile: (input: {
    birthdate?: string;
    refLatitude?: number;
    refLongitude?: number;
  }) => api.patch("/users/me/client-profile", input).then((r) => r.data),

  approveRoleAssignment: (id: string) =>
    api
      .post<{ id: string; status: string }>(`/users/role-assignments/${id}/approve`)
      .then((r) => r.data),

  rejectRoleAssignment: (id: string, reason?: string) =>
    api
      .post<{ id: string; status: string }>(`/users/role-assignments/${id}/reject`, { reason })
      .then((r) => r.data),
};
