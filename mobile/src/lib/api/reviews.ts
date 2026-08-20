import { api } from "./client";
import type { FavoriteProfessional, PublicReviewsPage, Review } from "./types";

export const reviewsApi = {
  create: (
    appointmentId: string,
    input: { rating: number; comment?: string; isPublic?: boolean },
  ) => api.post<Review>(`/appointments/${appointmentId}/review`, input).then((r) => r.data),

  reply: (id: string, reply: string) =>
    api.post<Review>(`/reviews/${id}/reply`, { reply }).then((r) => r.data),

  mine: () => api.get<Review[]>("/me/reviews").then((r) => r.data),

  forProfessional: (slug: string, params?: { limit?: number; cursor?: string }) =>
    api.get<PublicReviewsPage>(`/professionals/${slug}/reviews`, { params }).then((r) => r.data),

  favorites: () => api.get<FavoriteProfessional[]>("/me/favorites").then((r) => r.data),

  addFavorite: (slug: string) =>
    api
      .post<{ professionalId: string; favorited: true }>(`/professionals/${slug}/favorites`)
      .then((r) => r.data),

  removeFavorite: (slug: string) =>
    api
      .delete<{ professionalId: string; favorited: false }>(`/professionals/${slug}/favorites`)
      .then((r) => r.data),
};
