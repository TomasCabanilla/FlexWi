import { billedHoursWithinBlock } from './billing.util';

const at = (iso: string) => new Date(iso);
const START = at('2026-07-01T10:00:00.000Z');
const END = at('2026-07-01T14:00:00.000Z'); // bloque de 4 horas

describe('billedHoursWithinBlock (alquiler medido, CLAUDE.md §6)', () => {
  it('uso parcial dentro del bloque → cobra el tiempo real', () => {
    expect(billedHoursWithinBlock(at('2026-07-01T10:00:00Z'), at('2026-07-01T11:30:00Z'), START, END)).toBe(1.5);
  });

  it('check-out DESPUÉS del fin del bloque → se acota al bloque (no cobra de más)', () => {
    // se queda hasta las 16:00 pero el bloque termina 14:00 → máx 4h
    expect(billedHoursWithinBlock(START, at('2026-07-01T16:00:00Z'), START, END)).toBe(4);
  });

  it('check-in ANTES del inicio del bloque → se acota al inicio', () => {
    expect(billedHoursWithinBlock(at('2026-07-01T09:00:00Z'), at('2026-07-01T12:00:00Z'), START, END)).toBe(2);
  });

  it('check-out antes que check-in (o fuera del bloque) → 0, nunca negativo', () => {
    expect(billedHoursWithinBlock(at('2026-07-01T13:00:00Z'), at('2026-07-01T12:00:00Z'), START, END)).toBe(0);
    expect(billedHoursWithinBlock(at('2026-07-01T20:00:00Z'), at('2026-07-01T21:00:00Z'), START, END)).toBe(0);
  });

  it('uso del bloque completo → bookedHours', () => {
    expect(billedHoursWithinBlock(START, END, START, END)).toBe(4);
  });
});
