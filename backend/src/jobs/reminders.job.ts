import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationsService } from '../notifications/notifications.service';

/**
 * Despacho de recordatorios de turno (AppointmentReminder, Paso 7). Envía los SCHEDULED
 * cuya remindAt ya pasó por el canal correspondiente y los marca SENT/FAILED (CAS por fila).
 * No corre en NODE_ENV=test (el barrido se prueba llamando al service directamente).
 */
@Injectable()
export class RemindersJob {
  private readonly logger = new Logger(RemindersJob.name);

  constructor(private readonly notifications: NotificationsService) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const { sent, skipped } = await this.notifications.dispatchDueReminders();
    if (sent || skipped) {
      this.logger.debug(`reminders: ${sent} enviados, ${skipped} omitidos`);
    }
  }
}
