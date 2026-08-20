import { api } from "./client";
import type {
  DiscoveredProfessional,
  DocStatus,
  DocType,
  ProfessionalDocument,
  ProfessionalProfile,
  ProfessionalService,
  ProfValidationStatus,
  PublicProfessionalProfile,
} from "./types";

export interface DiscoverProfessionalsInput {
  lat?: number;
  lng?: number;
  radiusKm?: number;
  categoryId?: string;
  q?: string;
  limit?: number;
}

export interface CreateProfessionalProfileInput {
  displayName?: string;
  slug?: string;
  bio?: string;
  baseLatitude?: number;
  baseLongitude?: number;
  serviceRadiusKm?: number;
}

export interface CreateServiceInput {
  name: string;
  durationMin: number;
  price: string;
  categoryId?: string;
  isPopular?: boolean;
}

/** Franja de atención semanal del profesional. 0=domingo … 6=sábado. */
export interface ProAvailabilitySlot {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isAvailable?: boolean;
}

export const professionalsApi = {
  /** Horario de atención propio (lo que define qué puede reservar un cliente). */
  myAvailability: () =>
    api.get<ProAvailabilitySlot[]>("/professionals/me/availability").then((r) => r.data),
  setMyAvailability: (slots: ProAvailabilitySlot[]) =>
    api
      .put<ProAvailabilitySlot[]>("/professionals/me/availability", {
        slots: slots.map(({ dayOfWeek, startTime, endTime }) => ({ dayOfWeek, startTime, endTime })),
      })
      .then((r) => r.data),

  /** Horarios libres de un día concreto, ya cruzados con los turnos tomados. */
  availableSlots: (slug: string, date: string, durationMin: number) =>
    api
      .get<{ date: string; slots: string[] }>(`/professionals/${slug}/slots`, {
        params: { date, durationMin },
      })
      .then((r) => r.data),

  createProfile: (input: CreateProfessionalProfileInput) =>
    api.post<ProfessionalProfile>("/professionals/me", input).then((r) => r.data),

  myProfile: () => api.get<ProfessionalProfile>("/professionals/me").then((r) => r.data),

  updateProfile: (input: Partial<CreateProfessionalProfileInput>) =>
    api.patch<ProfessionalProfile>("/professionals/me", input).then((r) => r.data),

  createService: (input: CreateServiceInput) =>
    api.post<ProfessionalService>("/professionals/me/services", input).then((r) => r.data),

  myServices: () => api.get<ProfessionalService[]>("/professionals/me/services").then((r) => r.data),

  updateService: (id: string, input: Partial<CreateServiceInput> & { isActive?: boolean }) =>
    api.patch<ProfessionalService>(`/professionals/me/services/${id}`, input).then((r) => r.data),

  deleteService: (id: string) => api.delete(`/professionals/me/services/${id}`),

  setCategory: (categoryId: string) =>
    api.put(`/professionals/me/categories/${categoryId}`).then((r) => r.data),

  removeCategory: (categoryId: string) => api.delete(`/professionals/me/categories/${categoryId}`),

  requestDocumentUpload: (documentType: DocType, contentType: string) =>
    api
      .post<{
        document: { id: string; documentType: DocType; status: DocStatus };
        upload: { url: string; fields: Record<string, string> };
      }>("/professionals/me/documents", { documentType, contentType })
      .then((r) => r.data),

  myDocuments: () =>
    api.get<ProfessionalDocument[]>("/professionals/me/documents").then((r) => r.data),

  adminListDocuments: (status?: DocStatus) =>
    api
      .get<(ProfessionalDocument & { professionalId: string })[]>("/professionals/admin/documents", {
        params: { status },
      })
      .then((r) => r.data),

  adminReviewDocument: (id: string, status: "APPROVED" | "REJECTED") =>
    api
      .post<{ id: string; status: DocStatus }>(`/professionals/admin/documents/${id}/review`, { status })
      .then((r) => r.data),

  adminSetValidation: (profileId: string, status: ProfValidationStatus) =>
    api
      .post<{ id: string; validationStatus: ProfValidationStatus; isVerified: boolean }>(
        `/professionals/admin/${profileId}/validation`,
        { status },
      )
      .then((r) => r.data),

  discover: (input: DiscoverProfessionalsInput) =>
    api.get<DiscoveredProfessional[]>("/professionals/discover", { params: input }).then((r) => r.data),

  publicProfile: (slug: string) =>
    api.get<PublicProfessionalProfile>(`/professionals/${slug}`).then((r) => r.data),

  publicServices: (slug: string) =>
    api
      .get<Pick<ProfessionalService, "id" | "name" | "durationMin" | "price" | "isPopular">[]>(
        `/professionals/${slug}/services`,
      )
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

export async function uploadProfessionalDocument(documentType: DocType, file: File): Promise<void> {
  const { upload } = await professionalsApi.requestDocumentUpload(documentType, file.type);
  await uploadFileToPresignedPost(upload.url, upload.fields, file);
}
