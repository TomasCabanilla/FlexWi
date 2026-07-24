import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marca un endpoint como público (sin JWT). El JwtAuthGuard global lo respeta.
 * Ej: healthcheck, login, registro, webhooks.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
