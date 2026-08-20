// Mapea cada valor de enum de estado a una etiqueta en español + clases de color para <Badge>.
export interface StatusMeta {
  label: string;
  className: string;
}

const neutral = "bg-muted text-muted-foreground border-transparent";
const info = "bg-primary/10 text-primary border-transparent";
const success = "bg-success/15 text-success border-transparent dark:text-success";
const warning = "bg-warning/20 text-warning-foreground border-transparent";
const danger = "bg-destructive/10 text-destructive border-transparent";

export const appointmentStatusMeta: Record<string, StatusMeta> = {
  // "Solicitado" se leía como si la reserva no hubiera funcionado. El horario SÍ quedó
  // tomado; lo único pendiente es que el profesional elija el local.
  REQUESTED: { label: "Falta el lugar", className: warning },
  LOCATION_PROPOSED: { label: "Elegí el lugar", className: info },
  RENEGOTIATING: { label: "Buscando otro lugar", className: warning },
  CONFIRMED: { label: "Confirmado", className: success },
  IN_PROGRESS: { label: "En curso", className: info },
  COMPLETED: { label: "Completado", className: success },
  NO_SHOW: { label: "No se presentó", className: danger },
  CANCELLED: { label: "Cancelado", className: neutral },
  EXPIRED: { label: "Vencido", className: neutral },
};

export const spaceBookingStatusMeta: Record<string, StatusMeta> = {
  HELD: { label: "Retenido", className: warning },
  CONFIRMED: { label: "Confirmado", className: success },
  IN_PROGRESS: { label: "En curso", className: info },
  COMPLETED: { label: "Completado", className: success },
  CANCELLED: { label: "Cancelado", className: neutral },
  EXPIRED: { label: "Vencido", className: neutral },
};

export const docStatusMeta: Record<string, StatusMeta> = {
  PENDING: { label: "Pendiente", className: warning },
  APPROVED: { label: "Aprobado", className: success },
  REJECTED: { label: "Rechazado", className: danger },
};

export const roleStatusMeta: Record<string, StatusMeta> = {
  PENDING: { label: "Pendiente", className: warning },
  APPROVED: { label: "Aprobado", className: success },
  REJECTED: { label: "Rechazado", className: danger },
};

export const userStatusMeta: Record<string, StatusMeta> = {
  PENDING: { label: "Pendiente", className: warning },
  ACTIVE: { label: "Activo", className: success },
  SUSPENDED: { label: "Suspendido", className: danger },
  DELETED: { label: "Eliminado", className: neutral },
};

export const disputeStatusMeta: Record<string, StatusMeta> = {
  NONE: { label: "Sin disputa", className: neutral },
  OPEN: { label: "Disputa abierta", className: danger },
  RESOLVED_OWNER: { label: "Resuelta a favor del dueño", className: success },
  RESOLVED_PROFESSIONAL: { label: "Resuelta a favor del profesional", className: success },
  RESOLVED_SPLIT: { label: "Resuelta (split)", className: success },
};

export const venueStatusMeta: Record<string, StatusMeta> = {
  PENDING: { label: "Pendiente", className: warning },
  ACTIVE: { label: "Activo", className: success },
  INACTIVE: { label: "Inactivo", className: neutral },
};

export const spaceStatusMeta: Record<string, StatusMeta> = {
  ACTIVE: { label: "Activo", className: success },
  INACTIVE: { label: "Inactivo", className: neutral },
};

export const validationStatusMeta: Record<string, StatusMeta> = {
  PENDING: { label: "Pendiente de validación", className: warning },
  VERIFIED: { label: "Verificado", className: success },
  REJECTED: { label: "Rechazado", className: danger },
};

export const sellerAccountStatusMeta: Record<string, StatusMeta> = {
  NOT_LINKED: { label: "Sin vincular", className: neutral },
  PENDING: { label: "Pendiente", className: warning },
  LINKED: { label: "Vinculada", className: success },
  EXPIRED: { label: "Vencida", className: warning },
  REVOKED: { label: "Revocada", className: danger },
};

export function meta(map: Record<string, StatusMeta>, key: string): StatusMeta {
  return map[key] ?? { label: key, className: neutral };
}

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

export const tierLabels: Record<string, string> = {
  BRONZE: "Bronce",
  SILVER: "Plata",
  GOLD: "Oro",
  PLATINUM: "Platino",
};
