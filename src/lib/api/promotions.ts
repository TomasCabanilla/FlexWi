import { api } from "./client";
import type {
  DiscountType,
  Promotion,
  RentalPromoEligibility,
  RentalPromoType,
  SpaceRentalPromo,
} from "./types";

export interface CreatePromotionInput {
  title: string;
  promoCode: string;
  discountType: DiscountType;
  discountValue: string;
  startsAt: string;
  endsAt: string;
  maxRedemptions?: number;
  serviceIds?: string[];
}

export interface UpdatePromotionInput {
  title?: string;
  endsAt?: string;
  maxRedemptions?: number;
}

export interface CreateRentalPromoInput {
  title: string;
  promoType: RentalPromoType;
  value: string;
  eligibility?: RentalPromoEligibility;
  minRating?: string;
  venueId?: string;
  spaceId?: string;
  startsAt: string;
  endsAt: string;
  maxRedemptions?: number;
  oncePerPro?: boolean;
}

export const promotionsApi = {
  create: (input: CreatePromotionInput) =>
    api.post<Promotion>("/promotions", input).then((r) => r.data),
  mine: () => api.get<Promotion[]>("/promotions/mine").then((r) => r.data),
  update: (id: string, input: UpdatePromotionInput) =>
    api.patch<Promotion>(`/promotions/${id}`, input).then((r) => r.data),
  remove: (id: string) => api.delete<{ deleted: true }>(`/promotions/${id}`).then((r) => r.data),
  preview: (code: string, appointmentId: string) =>
    api
      .get<{ valid: boolean; title?: string; discount: string }>("/promotions/preview", {
        params: { code, appointmentId },
      })
      .then((r) => r.data),

  createRental: (input: CreateRentalPromoInput) =>
    api.post<SpaceRentalPromo>("/promotions/rental", input).then((r) => r.data),
  myRental: () => api.get<SpaceRentalPromo[]>("/promotions/rental/mine").then((r) => r.data),
  updateRental: (id: string, input: Partial<CreateRentalPromoInput> & { isActive?: boolean }) =>
    api.patch<SpaceRentalPromo>(`/promotions/rental/${id}`, input).then((r) => r.data),
  removeRental: (id: string) =>
    api.delete<{ deleted: true }>(`/promotions/rental/${id}`).then((r) => r.data),
  previewRental: (spaceBookingId: string) =>
    api
      .get<{ valid: boolean; discount: string }>("/promotions/rental/preview", {
        params: { spaceBookingId },
      })
      .then((r) => r.data),
};
