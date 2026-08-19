import { api } from "./client";
import type { AdminAnalytics, OwnerAnalytics, OwnerDemand, ProfessionalAnalytics } from "./types";

export interface AnalyticsRangeInput {
  from?: string;
  to?: string;
  venueId?: string;
}

export const analyticsApi = {
  owner: (params?: AnalyticsRangeInput) =>
    api.get<OwnerAnalytics>("/analytics/owner", { params }).then((r) => r.data),
  ownerDemand: (params?: AnalyticsRangeInput) =>
    api.get<OwnerDemand>("/analytics/owner/demand", { params }).then((r) => r.data),
  professional: (params?: AnalyticsRangeInput) =>
    api.get<ProfessionalAnalytics>("/analytics/professional", { params }).then((r) => r.data),
  admin: (params?: AnalyticsRangeInput) =>
    api.get<AdminAnalytics>("/analytics/admin", { params }).then((r) => r.data),
};
