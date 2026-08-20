/**
 * Utilidades de fecha/hora compartidas por los selectores.
 *
 * Todo lo de acá trabaja en hora LOCAL del teléfono y devuelve `Date` o strings "HH:mm".
 * La conversión a instante absoluto (ISO/UTC) la hace quien llama, justo antes de mandar al
 * backend: mezclar las dos cosas es como aparecen los turnos corridos una hora.
 */

export const WEEKDAYS_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
export const WEEKDAYS_LONG = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];
export const MONTHS_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];
export const MONTHS_LONG = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

export function addDays(d: Date, days: number): Date {
  const c = new Date(d);
  c.setDate(c.getDate() + days);
  return c;
}

export function isSameDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

/** Minutos desde medianoche → "HH:mm". */
export function minutesToLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "HH:mm" → minutos desde medianoche. Devuelve 0 si el string está roto. */
export function labelToMinutes(label: string): number {
  const [h, m] = label.split(":").map((n) => Number.parseInt(n, 10));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/** Etiqueta de dos líneas para el carrusel de días: "Hoy / 18 ago". */
export function dayLabel(d: Date, today = new Date()): { top: string; bottom: string } {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(today).getTime()) / 86_400_000);
  const bottom = `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  if (diff === 0) return { top: "Hoy", bottom };
  if (diff === 1) return { top: "Mañana", bottom };
  return { top: WEEKDAYS_SHORT[d.getDay()], bottom };
}

/** "2026-08-18" en hora local — el formato que espera el backend para un día suelto. */
export function toDateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Inverso de `toDateKey`: parsea sin que el navegador lo interprete como UTC. */
export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map((n) => Number.parseInt(n, 10));
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** Combina un día local con minutos desde medianoche en un instante. */
export function atMinutes(day: Date, minutes: number): Date {
  const d = startOfDay(day);
  d.setMinutes(minutes);
  return d;
}

/** Matriz de semanas (domingo primero) para pintar el mes; los huecos son `null`. */
export function monthGrid(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = Array.from({ length: first.getDay() }, () => null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(new Date(year, month, day));
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
