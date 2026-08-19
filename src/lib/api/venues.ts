import { api } from "./client";
import type {
  DisputeStatus,
  DocStatus,
  DocType,
  OwnerDocument,
  OwnerProfile,
  Space,
  SpaceAvailability,
  SpaceAvailabilityException,
  SpaceBookingStatus,
  SpacePhoto,
  SpaceStatus,
  SpaceType,
  Venue,
  VenueStatus,
} from "./types";

export interface OwnerVenueBooking {
  id: string;
  startDatetime: string;
  endDatetime: string;
  bookedHours: string;
  actualHours: string | null;
  totalAmount: string;
  status: SpaceBookingStatus;
  disputeStatus: DisputeStatus;
  space: { name: string };
  professional: { user: { firstName: string; lastName: string } };
}

export interface CreateVenueInput {
  name: string;
  description?: string;
  address: string;
  city: string;
  timezone?: string;
  lat: number;
  lng: number;
}

/** Un espacio con todo lo suyo, para el alta guiada que manda el local entero de una vez. */
export interface CreateSpaceFullInput extends CreateSpaceInput {
  photos?: string[];
  amenities?: string[];
  categoryIds?: string[];
  availability?: WeeklySlotInput[];
}

export interface CreateVenueFullInput extends CreateVenueInput {
  spaces: CreateSpaceFullInput[];
}

/** Espacio tal como lo devuelve el listado del dueño: con sus relaciones ya resueltas. */
export interface OwnerSpace extends Space {
  photos: SpacePhoto[];
  amenities: { id: string; name: string }[];
  categories: { category: { id: string; name: string; slug: string } }[];
  _count: { availability: number };
}

export interface CreateSpaceInput {
  name: string;
  spaceType: SpaceType;
  capacity?: number;
  basePriceHour: string;
  autoApprove?: boolean;
}

export interface WeeklySlotInput {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isAvailable?: boolean;
  priceMultiplier?: number;
}

export const venuesApi = {
  create: (input: CreateVenueInput) => api.post<Venue>("/venues", input).then((r) => r.data),
  /** Alta completa en una sola llamada: o entra el local entero, o no entra nada. */
  createFull: (input: CreateVenueFullInput) =>
    api.post<Venue>("/venues/full", input).then((r) => r.data),
  listMine: () => api.get<Venue[]>("/venues").then((r) => r.data),
  getOne: (venueId: string) => api.get<Venue>(`/venues/${venueId}`).then((r) => r.data),
  update: (venueId: string, input: Partial<CreateVenueInput>) =>
    api.patch<Venue>(`/venues/${venueId}`, input).then((r) => r.data),
  setStatus: (venueId: string, status: Extract<VenueStatus, "ACTIVE" | "INACTIVE">) =>
    api.patch<Venue>(`/venues/${venueId}/status`, { status }).then((r) => r.data),
  createSpace: (venueId: string, input: CreateSpaceInput) =>
    api.post<Space>(`/venues/${venueId}/spaces`, input).then((r) => r.data),
  listSpaces: (venueId: string) =>
    api.get<OwnerSpace[]>(`/venues/${venueId}/spaces`).then((r) => r.data),
  listBookings: (venueId: string) =>
    api.get<OwnerVenueBooking[]>(`/venues/${venueId}/bookings`).then((r) => r.data),
};

export const spacesApi = {
  update: (
    spaceId: string,
    // amenities/categoryIds son reemplazo total: mandás el estado final, no un diff.
    input: Partial<CreateSpaceInput> & {
      status?: SpaceStatus;
      amenities?: string[];
      categoryIds?: string[];
    },
  ) => api.patch<Space>(`/spaces/${spaceId}`, input).then((r) => r.data),
  setAvailability: (spaceId: string, slots: WeeklySlotInput[]) =>
    api
      .put<{ weekly: SpaceAvailability[]; exceptions: SpaceAvailabilityException[] }>(
        `/spaces/${spaceId}/availability`,
        { slots },
      )
      .then((r) => r.data),
  getAvailability: (spaceId: string) =>
    api
      .get<{ weekly: SpaceAvailability[]; exceptions: SpaceAvailabilityException[] }>(
        `/spaces/${spaceId}/availability`,
      )
      .then((r) => r.data),
  addException: (spaceId: string, input: { exceptionDate: string; isAvailable: boolean; reason?: string }) =>
    api
      .post<SpaceAvailabilityException>(`/spaces/${spaceId}/exceptions`, input)
      .then((r) => r.data),

  listPhotos: (spaceId: string) => api.get<SpacePhoto[]>(`/spaces/${spaceId}/photos`).then((r) => r.data),
  addPhoto: (spaceId: string, url: string) =>
    api.post<SpacePhoto>(`/spaces/${spaceId}/photos`, { url }).then((r) => r.data),
  removePhoto: (spaceId: string, photoId: string) =>
    api.delete<{ deleted: true }>(`/spaces/${spaceId}/photos/${photoId}`).then((r) => r.data),
};

/** Tope de fotos por espacio; el backend lo valida igual (regla de producto). */
export const MAX_SPACE_PHOTOS = 3;

export interface CreateOwnerProfileInput {
  businessName: string;
  cuit?: string;
}

export const ownersApi = {
  createProfile: (input: CreateOwnerProfileInput) =>
    api.post<OwnerProfile>("/owners/me", input).then((r) => r.data),
  myProfile: () => api.get<OwnerProfile>("/owners/me").then((r) => r.data),
  updateProfile: (input: Partial<CreateOwnerProfileInput>) =>
    api.patch<OwnerProfile>("/owners/me", input).then((r) => r.data),
  requestDocumentUpload: (documentType: DocType, contentType: string) =>
    api
      .post<{
        document: { id: string; documentType: DocType; status: DocStatus };
        upload: { url: string; fields: Record<string, string> };
      }>("/owners/me/documents", { documentType, contentType })
      .then((r) => r.data),
  myDocuments: () => api.get<OwnerDocument[]>("/owners/me/documents").then((r) => r.data),
  adminListDocuments: (status?: DocStatus) =>
    api
      .get<(OwnerDocument & { ownerId: string })[]>("/owners/admin/documents", { params: { status } })
      .then((r) => r.data),
  adminReviewDocument: (id: string, status: "APPROVED" | "REJECTED") =>
    api
      .post<{ id: string; status: DocStatus }>(`/owners/admin/documents/${id}/review`, { status })
      .then((r) => r.data),
};

async function uploadFileToPresignedPost(
  url: string,
  fields: Record<string, string>,
  file: File,
): Promise<void> {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.append(key, value);
  formData.append("file", file);
  const res = await fetch(url, { method: "POST", body: formData });
  if (!res.ok) throw new Error("No se pudo subir el archivo");
}

export async function uploadOwnerDocument(documentType: DocType, file: File): Promise<void> {
  const { upload } = await ownersApi.requestDocumentUpload(documentType, file.type);
  await uploadFileToPresignedPost(upload.url, upload.fields, file);
}
