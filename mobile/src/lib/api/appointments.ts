import { api } from "./client";
import type { Appointment, AvailableVenueOption } from "./types";

export interface RequestAppointmentInput {
  professionalId: string;
  serviceIds: string[];
  startDatetime: string;
  clientRefLatitude: number;
  clientRefLongitude: number;
}

export interface RespondProposalInput {
  accept: boolean;
  cardToken?: string;
  redemptionId?: string;
  promoCode?: string;
}

export const appointmentsApi = {
  request: (input: RequestAppointmentInput) =>
    api.post<Appointment>("/appointments", input).then((r) => r.data),

  mine: () => api.get<Appointment[]>("/appointments/mine").then((r) => r.data),

  incoming: () => api.get<Appointment[]>("/appointments/incoming").then((r) => r.data),

  getOne: (id: string) => api.get<Appointment>(`/appointments/${id}`).then((r) => r.data),

  availableVenues: (id: string) =>
    api.get<AvailableVenueOption[]>(`/appointments/${id}/available-venues`).then((r) => r.data),

  propose: (id: string, venueId: string, spaceId: string) =>
    api.post(`/appointments/${id}/propose`, { venueId, spaceId }).then((r) => r.data),

  respond: (id: string, input: RespondProposalInput) =>
    api
      .post<{ id: string; status: string }>(`/appointments/${id}/respond`, input)
      .then((r) => r.data),

  /** Cancelación explícita. La puede disparar el cliente o el profesional. */
  cancel: (id: string, reason?: string) =>
    api
      .post<{ id: string; status: string }>(`/appointments/${id}/cancel`, { reason })
      .then((r) => r.data),

  /** "Ya llegué": no cambia el estado del turno, le avisa al profesional. */
  arrived: (id: string) =>
    api.post<{ id: string; arrivedAt: string }>(`/appointments/${id}/arrived`).then((r) => r.data),

  markNoShow: (id: string) =>
    api
      .post<{
        id: string;
        status: string;
        penaltyCharged: boolean;
        forgiven?: boolean;
        penaltyAmount?: string;
      }>(`/appointments/${id}/no-show`)
      .then((r) => r.data),
};
