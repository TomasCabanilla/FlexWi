export * from "./types";
export * from "./client";
export { authApi, usersApi } from "./auth";
export type { RegisterInput, LoginInput } from "./auth";
export { professionalsApi, uploadProfessionalDocument } from "./professionals";
export type { CreateProfessionalProfileInput, CreateServiceInput } from "./professionals";
export { venuesApi, spacesApi, ownersApi, uploadOwnerDocument } from "./venues";
export type {
  CreateVenueInput,
  CreateSpaceInput,
  WeeklySlotInput,
  CreateOwnerProfileInput,
  OwnerVenueBooking,
} from "./venues";
export { availabilityApi } from "./availability";
export type { FindAvailableSpacesInput } from "./availability";
export { catalogApi } from "./catalog";
export type { CreateCategoryInput } from "./catalog";
export { appointmentsApi } from "./appointments";
export type { RequestAppointmentInput, RespondProposalInput } from "./appointments";
export { rentalsApi } from "./rentals";
export type { CreateRentalInput } from "./rentals";
export { paymentsApi } from "./payments";
export { promotionsApi } from "./promotions";
export type {
  CreatePromotionInput,
  UpdatePromotionInput,
  CreateRentalPromoInput,
} from "./promotions";
export { proRewardsApi } from "./pro-rewards";
export { gamificationApi } from "./gamification";
export type { CreateRewardInput } from "./gamification";
export { reviewsApi } from "./reviews";
export { notificationsApi } from "./notifications";
export { analyticsApi } from "./analytics";
export type { AnalyticsRangeInput } from "./analytics";
export { adminApi } from "./admin";
export type { ListUsersParams, AuditLogParams } from "./admin";
