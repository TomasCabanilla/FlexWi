// Tipos y enums espejados 1:1 desde prisma/schema.prisma del backend (flexwi-backend).
// Los campos Decimal de Prisma serializan como string en JSON — nunca number.

export type UserRole = "CLIENT" | "PROFESSIONAL" | "OWNER" | "ADMIN";
export type RoleStatus = "PENDING" | "APPROVED" | "REJECTED";
export type UserStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "DELETED";

export type ProfValidationStatus = "PENDING" | "VERIFIED" | "REJECTED";
export type DocType = "DNI" | "MATRICULA" | "CUIT" | "CONSTANCIA_AFIP" | "OTHER";
export type DocStatus = "PENDING" | "APPROVED" | "REJECTED";

export type VenueStatus = "PENDING" | "ACTIVE" | "INACTIVE";
export type SpaceType = "CHAIR" | "ROOM" | "DESK" | "STATION" | "OTHER";
export type SpaceStatus = "ACTIVE" | "INACTIVE";

export type AppointmentStatus =
  | "REQUESTED"
  | "LOCATION_PROPOSED"
  | "RENEGOTIATING"
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "NO_SHOW"
  | "CANCELLED"
  | "EXPIRED";

export type SpaceBookingStatus =
  "HELD" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "EXPIRED";

export type ProposalStatus = "PROPOSED" | "ACCEPTED" | "REJECTED" | "EXPIRED";
export type DisputeStatus =
  "NONE" | "OPEN" | "RESOLVED_OWNER" | "RESOLVED_PROFESSIONAL" | "RESOLVED_SPLIT";

export type SellerAccountStatus = "NOT_LINKED" | "PENDING" | "LINKED" | "EXPIRED" | "REVOKED";

export type DiscountType = "PERCENTAGE" | "FIXED";
export type RentalPromoType = "PCT_OFF" | "FIXED_OFF" | "FIRST_HOUR_FREE" | "FIRST_N_HOURS_FREE";
export type RentalPromoEligibility = "ALL_PROS" | "VERIFIED_ONLY" | "MIN_RATING" | "NEW_TO_VENUE";

export type ProfessionalTier = "BRONZE" | "SILVER" | "GOLD" | "PLATINUM";
export type RentalCreditReason =
  "ACCRUAL_COMMISSION" | "REDEEM_RENTAL" | "EXPIRE" | "CLAWBACK" | "REDEEM_REVERSAL" | "ADJUSTMENT";

export type ClientLevel = "BRONZE" | "SILVER" | "GOLD" | "PLATINUM";
export type RewardType = "DISCOUNT_PCT" | "DISCOUNT_FIXED" | "FREE_SERVICE";
export type PointsReason = "EARNED_APPOINTMENT" | "REDEEMED" | "WHEEL_SPIN" | "ADJUSTMENT";

export type DevicePlatform = "IOS" | "ANDROID" | "WEB";
export type NotificationType =
  | "APPOINTMENT_REQUEST"
  | "LOCATION_PROPOSED"
  | "APPOINTMENT_CONFIRMED"
  | "APPOINTMENT_CANCELLED"
  | "REMINDER"
  | "PAYMENT"
  | "REVIEW"
  | "GENERIC";

// ---------------------------------------------------------------- auth / users

export interface PublicUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  activeRole: UserRole;
  emailVerified: boolean;
  status: UserStatus;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: PublicUser;
}

export interface RoleAssignment {
  id?: string;
  role: UserRole;
  status: RoleStatus;
}

export interface MeResponse extends Omit<PublicUser, never> {
  roles: RoleAssignment[];
}

// ---------------------------------------------------------------- professionals

export interface Category {
  id: string;
  name: string;
  slug: string;
  iconUrl: string | null;
  colorHex: string | null;
  isActive: boolean;
}

export interface ProfessionalProfile {
  id: string;
  userId: string;
  defaultVenueId: string | null;
  publicSlug: string;
  bio: string | null;
  validationStatus: ProfValidationStatus;
  isVerified: boolean;
  commissionRate: string;
  commissionTier: string;
  rewardTier: ProfessionalTier;
  rentalCreditBalance: string;
  tierEvaluatedAt: string | null;
  lifetimeCommissionGenerated: string;
  averageRating: string;
  totalReviews: number;
  baseLatitude: string | null;
  baseLongitude: string | null;
  serviceRadiusKm: number | null;
  displayName?: string | null;
  categories?: { category: Category }[];
  createdAt: string;
  updatedAt: string;
}

export interface ProfessionalService {
  id: string;
  professionalId: string;
  categoryId: string | null;
  name: string;
  durationMin: number;
  price: string;
  isPopular: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProfessionalPhoto {
  id: string;
  url: string;
  caption: string | null;
}

/**
 * Un bloque de local que el profesional alquiló: dónde va a estar y cuándo.
 *
 * Es lo que responde "¿a qué dirección voy?" antes de reservar. Sin esto el alquiler sólo lo
 * veía el dueño del local, y el cliente elegía profesional sin saber dónde lo iban a atender.
 */
export interface ProfessionalStation {
  venueId: string;
  venueName: string;
  address: string;
  city: string | null;
  lat: number;
  lng: number;
  spaceId: string;
  spaceName: string;
  startDatetime: string;
  endDatetime: string;
  /** Está atendiendo ahí en este preciso momento (ya hizo el check-in). */
  inProgress: boolean;
}

export interface PublicProfessionalProfile {
  id: string;
  slug: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  isVerified: boolean;
  averageRating: string;
  totalReviews: number;
  categories: Category[];
  services: Pick<ProfessionalService, "id" | "name" | "durationMin" | "price" | "isPopular">[];
  /** Galería de trabajos del profesional. */
  portfolio: ProfessionalPhoto[];
  /** Locales alquilados donde va a atender, del más próximo en adelante. */
  stations: ProfessionalStation[];
  /** El local donde está atendiendo ahora mismo, si hizo el check-in. */
  stationNow: ProfessionalStation | null;
}

export interface DiscoveredProfessional {
  id: string;
  slug: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  /** Primera foto del portfolio: hace de portada en la tarjeta de búsqueda. */
  coverUrl: string | null;
  isVerified: boolean;
  averageRating: string;
  totalReviews: number;
  categories: Category[];
  servicesCount: number;
  priceFrom: string | null;
  topServices: Pick<ProfessionalService, "id" | "name" | "durationMin" | "price" | "isPopular">[];
  distanceKm: number | null;
  location: { lat: number; lng: number; label: string | null; city: string | null };
  /** Próximos locales donde atiende (el backend manda unos pocos para la tarjeta). */
  stations: ProfessionalStation[];
  /** Atendiendo ahora mismo acá. Pesa distinto que "el jueves en X". */
  stationNow: ProfessionalStation | null;
}

export interface ProfessionalDocument {
  id: string;
  documentType: DocType;
  status: DocStatus;
  reviewedAt: string | null;
  downloadUrl: string;
  createdAt?: string;
  professionalId?: string;
}

// ---------------------------------------------------------------- venues / spaces

export interface Venue {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  address: string;
  city: string;
  timezone: string;
  lat: string;
  lng: string;
  status: VenueStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Space {
  id: string;
  venueId: string;
  name: string;
  spaceType: SpaceType;
  capacity: number;
  basePriceHour: string;
  autoApprove: boolean;
  status: SpaceStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SpaceAvailability {
  id: string;
  spaceId: string;
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isAvailable: boolean;
  priceMultiplier: string;
}

export interface SpaceAvailabilityException {
  id: string;
  spaceId: string;
  exceptionDate: string;
  isAvailable: boolean;
  reason: string | null;
}

export interface OwnerProfile {
  id: string;
  userId: string;
  businessName: string;
  cuit: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerDocument {
  id: string;
  documentType: DocType;
  status: DocStatus;
  reviewedAt: string | null;
  downloadUrl: string;
  ownerId?: string;
}

export interface SpacePhoto {
  id: string;
  url: string;
  isPrimary: boolean;
  sortOrder?: number;
}

export interface AvailableSpace {
  spaceId: string;
  spaceName: string;
  spaceType: SpaceType;
  basePriceHour: string;
  autoApprove: boolean;
  distanceKm: number | null;
  photos: SpacePhoto[];
  /** Rubros habilitados del espacio; vacío = apto para cualquier rubro. */
  categories: Category[];
  venue: {
    id: string;
    name: string;
    address: string;
    city: string;
    lat: string;
    lng: string;
    timezone: string;
  };
}

// ---------------------------------------------------------------- booking

export interface AppointmentService {
  serviceId: string;
  nameSnapshot: string;
  durationMinSnapshot: number;
  priceSnapshot: string;
  position: number;
}

export interface AppointmentProposal {
  id: string;
  appointmentId: string;
  professionalId: string;
  venueId: string;
  proposedStart: string;
  proposedEnd: string;
  distanceKm: string | null;
  status: ProposalStatus;
  expiresAt: string;
  respondedAt: string | null;
  createdAt: string;
}

export interface Appointment {
  id: string;
  clientId: string;
  professionalId: string;
  status: AppointmentStatus;
  startDatetime: string;
  totalDurationMin: number;
  totalAmount: string;
  clientRefLatitude?: string;
  clientRefLongitude?: string;
  qrCode?: string;
  confirmationCode?: string;
  proResponseDeadline: string;
  /** Ventana del cliente para aceptar el lugar propuesto. Null fuera de LOCATION_PROPOSED. */
  clientResponseDeadline?: string | null;
  renegotiationCount?: number;
  spaceBookingId: string | null;
  services: AppointmentService[];
  proposals?: AppointmentProposal[];
  professional?: { publicSlug: string; user: { firstName: string; lastName: string } };
  proposedVenue?: {
    id: string;
    name: string;
    address: string;
    city: string;
    lat: string;
    lng: string;
  } | null;
  client?: { user: { firstName: string } };
  createdAt: string;
  updatedAt: string;
}

export interface AvailableVenueOption {
  venueId: string;
  venueName: string;
  address: string;
  spaceId: string;
  spaceName: string;
  basePriceHour: string;
  stationed: boolean;
  distanceKm: number | null;
}

export interface SpaceBooking {
  id: string;
  spaceId: string;
  professionalId: string;
  startDatetime: string;
  endDatetime: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  autoCheckedOut: boolean;
  disputeStatus: DisputeStatus;
  bookedHours: string;
  actualHours: string | null;
  pricePerHour: string;
  totalAmount: string;
  status: SpaceBookingStatus;
  holdExpiresAt: string | null;
  autoApproved?: boolean;
  space?: { name: string; venue: { name: string; address: string } };
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------- payments

export interface SellerAccountInfo {
  status: SellerAccountStatus;
  collectorId?: string;
  expiresAt?: string | null;
  updatedAt?: string;
}

// ---------------------------------------------------------------- promotions

export interface Promotion {
  id: string;
  professionalId: string;
  title: string;
  promoCode: string;
  discountType: DiscountType;
  discountValue: string;
  startsAt: string;
  endsAt: string;
  maxRedemptions: number | null;
  isActive?: boolean;
  services: { serviceId: string }[];
  _count?: { appointments: number };
  createdAt: string;
}

export interface SpaceRentalPromo {
  id: string;
  ownerId: string;
  title: string;
  promoType: RentalPromoType;
  value: string;
  eligibility: RentalPromoEligibility;
  minRating: string | null;
  venueId: string | null;
  spaceId: string | null;
  startsAt: string;
  endsAt: string;
  maxRedemptions: number | null;
  oncePerPro: boolean;
  isActive: boolean;
  _count?: { redemptions: number };
  createdAt: string;
}

// ---------------------------------------------------------------- pro-rewards

export interface ProRewardsSummary {
  tier: ProfessionalTier;
  rentalCreditBalance: string;
  grantRate: number;
  completedLast90d: number;
  nextTier: ProfessionalTier | null;
  apptsToNextTier: number;
  eligibleToAccrue: boolean;
}

export interface RentalCreditLedgerEntry {
  id: string;
  professionalId: string;
  creditDelta: string;
  reason: RentalCreditReason;
  commissionBasis: string | null;
  balanceAfter: string;
  sourceTransactionId: string | null;
  spaceBookingId: string | null;
  monthYear: string | null;
  expiresAt: string | null;
  expiredAt: string | null;
  clawedBackAt: string | null;
  remainingAmount: string;
  description: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------- gamification

export interface GamificationSummary {
  pointsBalance: number;
  level: ClientLevel;
  availableSpins: number;
  completedLast12mo: number;
  nextLevelAt: number | null;
  toNextLevel: number;
}

export interface PointsTransaction {
  id: string;
  clientId: string;
  appointmentId: string | null;
  pointsDelta: number;
  reason: PointsReason;
  balanceAfter: number;
  createdAt: string;
}

export interface Reward {
  id: string;
  name: string;
  pointsCost: number;
  rewardType: RewardType;
  discountPct: string | null;
  value: string | null;
  isActive: boolean;
}

export interface RewardRedemption {
  id: string;
  clientId: string;
  rewardId: string;
  appointmentId: string | null;
  pointsSpent: number;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
  reward?: { name: string; rewardType: RewardType };
}

export interface WheelSpinResult {
  id: string;
  prizeLabel: string;
  prizeType: RewardType;
  prizeValue: string;
}

// ---------------------------------------------------------------- reviews

export interface Review {
  id: string;
  appointmentId: string;
  clientId: string;
  professionalId: string;
  rating: number;
  comment: string | null;
  isPublic: boolean;
  reply: string | null;
  createdAt: string;
}

export interface PublicReviewsPage {
  summary: { averageRating: string; totalReviews: number };
  items: {
    id: string;
    rating: number;
    comment: string | null;
    reply: string | null;
    createdAt: string;
    clientFirstName: string;
  }[];
  nextCursor: string | null;
}

export interface FavoriteProfessional {
  slug: string;
  displayName: string;
  averageRating: string;
  totalReviews: number;
  isVerified: boolean;
  favoritedAt: string;
}

// ---------------------------------------------------------------- notifications

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  isRead: boolean;
  relatedEntity: string | null;
  relatedId: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------- analytics

export interface OwnerAnalytics {
  range: { from: string; to: string };
  totalBookings: number;
  grossRentalRevenue: number;
  rentalHours: number;
  avgTicket: number;
  venues: {
    venueId: string;
    name: string;
    bookings: number;
    grossRevenue: number;
    rentalHours: number;
  }[];
}

export interface OwnerDemand {
  range: { from: string; to: string };
  buckets: { dayOfWeek: number; hour: number; bookings: number }[];
}

export interface ProfessionalAnalytics {
  range: { from: string; to: string };
  completedAppointments: number;
  grossServiceValue: number;
  estimatedCommission: number;
  estimatedNet: number;
  commissionRate: number;
  commissionTier: string;
  averageRating: number;
  totalReviews: number;
  noShowRate: number;
  byStatus: { status: AppointmentStatus; count: number }[];
}

export interface AdminAnalytics {
  range: { from: string; to: string };
  users: {
    byStatus: { status: UserStatus; count: number }[];
    byActiveRole: { role: UserRole; count: number }[];
  };
  catalog: { activeVenues: number; activeSpaces: number };
  appointments: { status: AppointmentStatus; count: number }[];
  money: {
    serviceGmv: number;
    estimatedCommission: number;
    estimatedCommissionRate: number;
    rentalRevenue: number;
    note: string;
  };
  reviews: { count: number; avgRating: number };
  loyalty: { outstandingPoints: number };
  queues: { openDisputes: number; pendingKycDocuments: number; pendingRoleRequests: number };
}

// ---------------------------------------------------------------- admin

export interface AdminUserListItem {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  status: UserStatus;
  activeRole: UserRole;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  roleAssignments: RoleAssignment[];
}

export interface AdminUserDetail extends AdminUserListItem {
  stats: {
    appointmentsAsClient: number;
    appointmentsAsProfessional: number;
    noShowCount: number;
    pointsBalance: number;
    level: ClientLevel | null;
  };
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminDispute {
  id: string;
  startDatetime: string;
  endDatetime: string;
  bookedHours: string;
  actualHours: string | null;
  totalAmount: string;
  professionalId: string;
  space: { name: string; venue: { name: string; ownerId: string } };
}

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ApiError {
  statusCode: number;
  message: string | string[];
  error?: string;
}
