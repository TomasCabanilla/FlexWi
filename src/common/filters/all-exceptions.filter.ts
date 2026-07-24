import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

/**
 * Catch-all de último recurso. Da forma consistente a la respuesta de error y
 * evita filtrar internals en 5xx. Las HttpException conservan su status/mensaje.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const payload =
      exception instanceof HttpException
        ? exception.getResponse()
        : { statusCode: status, message: 'Error interno del servidor' };

    if (status >= 500) {
      // Scrub de valores tipo token (corridas largas base64url/hex) antes de loguear,
      // por si un error inesperado arrastra un token en el mensaje/stack.
      const raw = exception instanceof Error ? (exception.stack ?? '') : String(exception);
      const scrubbed = raw.replace(/[A-Za-z0-9_-]{32,}/g, '[REDACTED]');
      this.logger.error(`${request.method} ${request.url} → ${status}`, scrubbed);
    }

    response
      .status(status)
      .json(typeof payload === 'string' ? { statusCode: status, message: payload } : payload);
  }
}
