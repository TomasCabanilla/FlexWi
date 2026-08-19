import { api } from "./client";
import type { AppNotification, DevicePlatform, Paginated } from "./types";

export const notificationsApi = {
  list: (params?: { unread?: boolean; limit?: number; cursor?: string }) =>
    api.get<Paginated<AppNotification>>("/notifications", { params }).then((r) => r.data),
  unreadCount: () => api.get<{ count: number }>("/notifications/unread-count").then((r) => r.data),
  markRead: (id: string) =>
    api.post<{ id: string; isRead: true }>(`/notifications/${id}/read`).then((r) => r.data),
  markAllRead: () => api.post<{ updated: number }>("/notifications/read-all").then((r) => r.data),
  registerDevice: (deviceToken: string, platform: DevicePlatform) =>
    api.post("/notifications/devices", { deviceToken, platform }).then((r) => r.data),
  unregisterDevice: (deviceToken: string) =>
    api.delete("/notifications/devices", { data: { deviceToken } }).then((r) => r.data),
};
