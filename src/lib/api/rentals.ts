import { api } from "./client";
import type { DisputeStatus, SpaceBooking } from "./types";

export interface CreateRentalInput {
  spaceId: string;
  startDatetime: string;
  endDatetime: string;
}

export const rentalsApi = {
  create: (input: CreateRentalInput) =>
    api.post<SpaceBooking>("/rentals", input).then((r) => r.data),

  mine: () => api.get<SpaceBooking[]>("/rentals/mine").then((r) => r.data),

  cancel: (id: string) =>
    api.post<{ id: string; status: string }>(`/rentals/${id}/cancel`).then((r) => r.data),

  checkIn: (id: string) => api.post<SpaceBooking>(`/rentals/${id}/check-in`).then((r) => r.data),

  checkOut: (id: string) => api.post<SpaceBooking>(`/rentals/${id}/check-out`).then((r) => r.data),

  extend: (id: string, newEndDatetime: string) =>
    api.post<SpaceBooking>(`/rentals/${id}/extend`, { newEndDatetime }).then((r) => r.data),

  openDispute: (id: string, reason: string) =>
    api
      .post<{ id: string; disputeStatus: DisputeStatus }>(`/rentals/${id}/dispute`, { reason })
      .then((r) => r.data),

  resolveDispute: (id: string, resolution: DisputeStatus, actualHours?: string) =>
    api
      .post<SpaceBooking>(`/rentals/${id}/resolve-dispute`, { resolution, actualHours })
      .then((r) => r.data),
};
