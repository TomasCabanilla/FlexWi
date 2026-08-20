import { api } from "./client";
import type { AvailableSpace } from "./types";

export interface FindAvailableSpacesInput {
  start: string;
  end: string;
  venueId?: string;
  city?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  categoryId?: string;
}

export const availabilityApi = {
  findSpaces: (input: FindAvailableSpacesInput) =>
    api.get<AvailableSpace[]>("/availability/spaces", { params: input }).then((r) => r.data),
};
