import { api } from "./client";
import type { Category } from "./types";

export interface CreateCategoryInput {
  name: string;
  slug?: string;
  iconUrl?: string;
  colorHex?: string;
}

export const catalogApi = {
  list: () => api.get<Category[]>("/categories").then((r) => r.data),
  getBySlug: (slug: string) => api.get<Category>(`/categories/${slug}`).then((r) => r.data),
  create: (input: CreateCategoryInput) =>
    api.post<Category>("/categories", input).then((r) => r.data),
  update: (id: string, input: Partial<CreateCategoryInput> & { isActive?: boolean }) =>
    api.patch<Category>(`/categories/${id}`, input).then((r) => r.data),
  deactivate: (id: string) => api.delete<Category>(`/categories/${id}`).then((r) => r.data),
};
