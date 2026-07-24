import { DateTime } from 'luxon';

export interface SpaceWindow {
  venue: { timezone: string };
  availability: Array<{
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isAvailable: boolean;
  }>;
  exceptions: Array<{ exceptionDate: Date; isAvailable: boolean }>;
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * ¿El rango [start,end) (UTC) cae dentro de una ventana de disponibilidad semanal del
 * espacio, en hora local del venue (DST-safe vía Luxon), sin excepción que lo cierre?
 * Lo usan tanto el cálculo de slots libres como el alquiler proactivo del profesional.
 */
export function isWithinWeeklyAvailability(space: SpaceWindow, start: Date, end: Date): boolean {
  const tz = space.venue.timezone;
  const localStart = DateTime.fromJSDate(start, { zone: 'utc' }).setZone(tz);
  const localEnd = DateTime.fromJSDate(end, { zone: 'utc' }).setZone(tz);
  if (!localStart.isValid || !localEnd.isValid) {
    return false;
  }
  // MVP: el bloque debe caer dentro de un mismo día local del venue.
  if (localStart.toISODate() !== localEnd.toISODate()) {
    return false;
  }

  const isoDate = localStart.toISODate();
  const exception = space.exceptions.find(
    (e) => DateTime.fromJSDate(e.exceptionDate, { zone: 'utc' }).toISODate() === isoDate,
  );
  if (exception && !exception.isAvailable) {
    return false;
  }

  const dow = localStart.weekday % 7; // Luxon: Lun=1..Dom=7 → Dom=0..Sáb=6
  const startMin = localStart.hour * 60 + localStart.minute;
  const endMin = localEnd.hour * 60 + localEnd.minute;

  return space.availability.some(
    (a) =>
      a.dayOfWeek === dow &&
      a.isAvailable &&
      hhmmToMinutes(a.openTime) <= startMin &&
      hhmmToMinutes(a.closeTime) >= endMin,
  );
}
