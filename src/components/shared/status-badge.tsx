import { Badge, type BadgeTone } from "@/components/ui/badge";
import type {
  AppointmentStatus,
  DisputeStatus,
  DocStatus,
  SellerAccountStatus,
  SpaceBookingStatus,
  SpaceStatus,
  VenueStatus,
} from "@/lib/api/types";

/**
 * Traducción de enums del backend a etiqueta + tono.
 *
 * En web esto vivía en `status-meta.ts` como pares (label, clases de Tailwind). Acá el tono
 * es un valor del `Badge` en vez de un string de clases: así el componente sigue siendo el
 * único que sabe qué color va con qué fondo, que es lo que evitó el bug de contraste.
 */
export type Meta = { label: string; tone: BadgeTone };

export const appointmentMeta: Record<AppointmentStatus, Meta> = {
  // "Solicitado" se leía como si la reserva no hubiera funcionado. El horario SÍ quedó
  // tomado; lo único pendiente es que el profesional elija el local.
  REQUESTED: { label: "Falta el lugar", tone: "warning" },
  LOCATION_PROPOSED: { label: "Elegí el lugar", tone: "info" },
  RENEGOTIATING: { label: "Buscando otro lugar", tone: "warning" },
  CONFIRMED: { label: "Confirmado", tone: "success" },
  IN_PROGRESS: { label: "En curso", tone: "info" },
  COMPLETED: { label: "Completado", tone: "success" },
  NO_SHOW: { label: "No se presentó", tone: "danger" },
  CANCELLED: { label: "Cancelado", tone: "neutral" },
  EXPIRED: { label: "Vencido", tone: "neutral" },
};

export const bookingMeta: Record<SpaceBookingStatus, Meta> = {
  // "Retenido" no explica nada: el bloque está tomado mientras el cliente decide.
  HELD: { label: "Esperando confirmación", tone: "warning" },
  CONFIRMED: { label: "Confirmado", tone: "success" },
  IN_PROGRESS: { label: "En curso", tone: "info" },
  COMPLETED: { label: "Completado", tone: "success" },
  CANCELLED: { label: "Cancelado", tone: "neutral" },
  EXPIRED: { label: "Vencido", tone: "neutral" },
};

export const docMeta: Record<DocStatus, Meta> = {
  PENDING: { label: "Pendiente", tone: "warning" },
  APPROVED: { label: "Aprobado", tone: "success" },
  REJECTED: { label: "Rechazado", tone: "danger" },
};

export const venueMeta: Record<VenueStatus, Meta> = {
  PENDING: { label: "Pendiente", tone: "warning" },
  ACTIVE: { label: "Activo", tone: "success" },
  INACTIVE: { label: "Inactivo", tone: "neutral" },
};

export const spaceMeta: Record<SpaceStatus, Meta> = {
  ACTIVE: { label: "Activo", tone: "success" },
  INACTIVE: { label: "Inactivo", tone: "neutral" },
};

export const disputeMeta: Record<DisputeStatus, Meta> = {
  NONE: { label: "Sin disputa", tone: "neutral" },
  OPEN: { label: "Disputa abierta", tone: "danger" },
  RESOLVED_OWNER: { label: "Resuelta: dueño", tone: "success" },
  RESOLVED_PROFESSIONAL: { label: "Resuelta: profesional", tone: "success" },
  RESOLVED_SPLIT: { label: "Resuelta: mitades", tone: "success" },
};

export const sellerMeta: Record<SellerAccountStatus, Meta> = {
  NOT_LINKED: { label: "Sin vincular", tone: "neutral" },
  PENDING: { label: "Pendiente", tone: "warning" },
  LINKED: { label: "Vinculada", tone: "success" },
  EXPIRED: { label: "Vencida", tone: "warning" },
  REVOKED: { label: "Revocada", tone: "danger" },
};

export const spaceTypeLabels: Record<string, string> = {
  CHAIR: "Sillón",
  ROOM: "Consultorio",
  DESK: "Escritorio",
  STATION: "Estación",
  OTHER: "Otro",
};

export const docTypeLabels: Record<string, string> = {
  DNI: "DNI",
  MATRICULA: "Matrícula profesional",
  CUIT: "CUIT",
  CONSTANCIA_AFIP: "Constancia de AFIP",
  OTHER: "Otro documento",
};

export const roleLabels: Record<string, string> = {
  CLIENT: "Cliente",
  PROFESSIONAL: "Profesional",
  OWNER: "Dueño de local",
  ADMIN: "Administrador",
};

/** Tramo de comisión del profesional. El enum crudo ("STANDARD") no dice nada en pantalla. */
export const commissionTierLabels: Record<string, string> = {
  STANDARD: "Estándar",
  REDUCED: "Reducida",
};

export const tierLabels: Record<string, string> = {
  BRONZE: "Bronce",
  SILVER: "Plata",
  GOLD: "Oro",
  PLATINUM: "Platino",
};

/**
 * Vigencia de una promoción.
 *
 * El backend no manda esto como enum: sólo guarda fechas y un `isActive`. Pero "empieza el
 * martes que viene" y "se terminó el mes pasado" no son la misma promoción, y sin
 * distinguirlas la lista muestra veinte tarjetas iguales. Vive acá, con el resto de los
 * mapeos estado→etiqueta, para que dueño y profesional no lo deduzcan cada uno a su manera.
 */
export type PromoPeriod = "SCHEDULED" | "ACTIVE" | "ENDED" | "PAUSED";

export const promoPeriodMeta: Record<PromoPeriod, Meta> = {
  ACTIVE: { label: "En curso", tone: "success" },
  SCHEDULED: { label: "Programada", tone: "info" },
  ENDED: { label: "Terminada", tone: "neutral" },
  PAUSED: { label: "Inactiva", tone: "warning" },
};

export function promoPeriod(promo: {
  startsAt: string;
  endsAt: string;
  isActive?: boolean;
}): PromoPeriod {
  // Apagada a mano gana sobre las fechas: si el dueño la pausó, no importa que esté vigente.
  if (promo.isActive === false) return "PAUSED";
  const now = Date.now();
  if (new Date(promo.startsAt).getTime() > now) return "SCHEDULED";
  if (new Date(promo.endsAt).getTime() < now) return "ENDED";
  return "ACTIVE";
}

/** Fallback explícito: si el backend suma un estado nuevo, se ve el código y no una celda vacía. */
function pick(map: Record<string, Meta>, key: string): Meta {
  return map[key] ?? { label: key, tone: "neutral" };
}

export function StatusBadge({ map, value }: { map: Record<string, Meta>; value: string }) {
  const m = pick(map, value);
  return <Badge tone={m.tone}>{m.label}</Badge>;
}
