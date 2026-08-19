export function formatMoney(
  value: string | number | null | undefined,
  opts?: { compact?: boolean },
): string {
  if (value === null || value === undefined) return "—";
  const n = typeof value === "string" ? Number(value) : value;
  if (Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: opts?.compact ? 0 : 2,
    notation: opts?.compact ? "compact" : "standard",
  }).format(n);
}

/**
 * Precio corto para los pines del mapa: tiene que entrar en una pastilla chica pero seguir
 * distinguiendo $1.800 de $2.200 (con redondeo a miles enteros ambos serían "$2k").
 */
export function formatPricePin(value: string | number): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "—";
  if (n < 1000) return `$${Math.round(n)}`;
  const thousands = n / 1000;
  // Un decimal hasta 10k (donde la diferencia importa), entero de ahí para arriba.
  return thousands < 10
    ? `$${thousands.toFixed(1).replace(".0", "")}k`
    : `$${Math.round(thousands)}k`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("es-AR").format(value);
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit" }).format(d);
}

export function formatRelative(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = d.getTime() - Date.now();
  const diffMin = Math.round(diffMs / 60_000);
  const rtf = new Intl.RelativeTimeFormat("es-AR", { numeric: "auto" });
  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, "minute");
  const diffHour = Math.round(diffMin / 60);
  if (Math.abs(diffHour) < 24) return rtf.format(diffHour, "hour");
  const diffDay = Math.round(diffHour / 24);
  if (Math.abs(diffDay) < 30) return rtf.format(diffDay, "day");
  const diffMonth = Math.round(diffDay / 30);
  return rtf.format(diffMonth, "month");
}

export function initials(firstName?: string | null, lastName?: string | null): string {
  const a = (firstName ?? "").trim().charAt(0);
  const b = (lastName ?? "").trim().charAt(0);
  return (a + b).toUpperCase() || "?";
}

export function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Rango de un bloque: "12 ago · 12:00 → 12:30".
 *
 * Antes se imprimían dos fechas completas ("12 de ago de 2026, 12:00 pm → 12 de ago de 2026,
 * 12:30 pm"): la mitad del texto era la misma fecha repetida, y lo único que se quería saber
 * —cuánto dura— quedaba enterrado. Si el bloque cruza de día, ahí sí se muestran las dos.
 */
export function formatRange(start: string | Date, end: string | Date): string {
  const a = typeof start === "string" ? new Date(start) : start;
  const b = typeof end === "string" ? new Date(end) : end;
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return "—";

  const day = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short" });
  const hour = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });

  const sameDay = a.toDateString() === b.toDateString();
  return sameDay
    ? `${day.format(a)} · ${hour.format(a)} → ${hour.format(b)}`
    : `${day.format(a)} ${hour.format(a)} → ${day.format(b)} ${hour.format(b)}`;
}
