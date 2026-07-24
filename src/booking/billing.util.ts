/**
 * Horas realmente usadas DENTRO del bloque reservado (CLAUDE.md §6, alquiler medido).
 * Nunca cuenta tiempo fuera de [blockStart, blockEnd]: el check-in se acota al inicio del
 * bloque y el check-out al fin del bloque. Así el dueño no puede inflar (no controla el
 * check-out) y el profesional no paga más allá del bloque sin una extensión.
 */
export function billedHoursWithinBlock(
  checkIn: Date,
  checkOut: Date,
  blockStart: Date,
  blockEnd: Date,
): number {
  const effectiveIn = Math.max(checkIn.getTime(), blockStart.getTime());
  const effectiveOut = Math.min(checkOut.getTime(), blockEnd.getTime());
  const ms = Math.max(0, effectiveOut - effectiveIn);
  return ms / 3_600_000;
}
