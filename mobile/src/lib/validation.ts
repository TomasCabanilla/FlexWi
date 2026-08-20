import { z } from "zod";

// Espeja las reglas de src/auth/dto/auth.dto.ts del backend, para que el usuario vea el error
// antes de mandar el request.
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Ingresá un email válido")
  .max(254);

export const passwordSchema = z
  .string()
  .min(10, "Mínimo 10 caracteres")
  .max(128)
  .regex(/[A-Za-z]/, "Debe incluir al menos una letra")
  .regex(/\d/, "Debe incluir al menos un número");

export const phoneSchema = z
  .string()
  .regex(/^\+[1-9]\d{6,14}$/, "Formato E.164, ej: +5491123456789")
  .optional()
  .or(z.literal(""));

export const moneyStringSchema = z
  .string()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, "Ingresá un monto válido, ej: 1500.00");
