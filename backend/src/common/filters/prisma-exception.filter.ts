import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

/**
 * Mapea errores de Prisma a HTTP. Crítico para concurrencia (CLAUDE.md §5):
 *
 *  - 23P01 (violación de constraint EXCLUDE anti-double-booking) llega vía
 *    $executeRaw/$queryRaw como P2010 (RawQueryFailed) con la metadata del error
 *    de Postgres → respondemos 409 "horario ya tomado". Un prisma.create() tipado
 *    NO surface esto como P2002, por eso los inserts HELD/CONFIRMED se hacen por raw.
 *  - P2002 (unique) → 409.
 *  - P2025 (no encontrado) → 404.
 *  - P2034 (write conflict / deadlock) → NO es 409 de negocio: es señal de reintento.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const mapped = this.map(exception);
    if (mapped.status >= 500) {
      this.logger.error(`Prisma ${exception.code}: ${exception.message}`);
    }
    response.status(mapped.status).json({
      statusCode: mapped.status,
      error: HttpStatus[mapped.status] ?? 'Error',
      message: mapped.message,
      code: exception.code,
    });
  }

  private map(exception: Prisma.PrismaClientKnownRequestError): {
    status: number;
    message: string;
  } {
    // EXCLUDE violation surfaced through raw SQL (P2010 → pg 23P01)
    if (exception.code === 'P2010' && this.isExclusionViolation(exception)) {
      return { status: HttpStatus.CONFLICT, message: 'Ese horario ya fue tomado' };
    }
    switch (exception.code) {
      case 'P2002':
        return { status: HttpStatus.CONFLICT, message: 'Recurso duplicado (restricción única)' };
      case 'P2025':
        return { status: HttpStatus.NOT_FOUND, message: 'Recurso no encontrado' };
      case 'P2003':
        return { status: HttpStatus.BAD_REQUEST, message: 'Referencia inválida (foreign key)' };
      case 'P2034':
        // write conflict / deadlock: el caller debería reintentar, no es error de negocio
        return {
          status: HttpStatus.SERVICE_UNAVAILABLE,
          message: 'Conflicto transitorio, reintentá',
        };
      default:
        return { status: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Error de base de datos' };
    }
  }

  private isExclusionViolation(exception: Prisma.PrismaClientKnownRequestError): boolean {
    const meta = exception.meta as { code?: string; message?: string } | undefined;
    const haystack = `${meta?.code ?? ''} ${meta?.message ?? ''} ${exception.message}`;
    return haystack.includes('23P01') || haystack.toLowerCase().includes('exclusion constraint');
  }
}

/**
 * Detecta una violación de constraint EXCLUDE (Postgres 23P01) en cualquier forma en que
 * Prisma la exponga: por raw SQL llega como PrismaClientKnownRequestError P2010 con meta;
 * por un update/create TIPADO (no-unique) llega como error sin tipar con 23P01 en el mensaje.
 * Por eso miramos el mensaje además del tipo. Lo usan los inserts/updates de booking.
 */
export function isExcludeConflict(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const meta = (error as { meta?: { code?: string; message?: string } } | null)?.meta;
  const haystack = `${message} ${meta?.code ?? ''} ${meta?.message ?? ''}`;
  return haystack.includes('23P01') || /exclusion constraint/i.test(haystack);
}

export { ConflictException, NotFoundException };
