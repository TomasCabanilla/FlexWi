import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientProfile } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_WHEEL_PRIZES, WheelPrize } from './gamification.constants';

interface WheelConfig {
  enabled: boolean;
  spinCostPoints: number;
  jurisdictionAllowlist: string[];
}

/**
 * Ruleta de premios (Paso 7) — APAGADA por default (feature flag; riesgo legal AR, requiere
 * sign-off de abogado de promociones/juegos antes de encender en prod).
 *
 * Diseño seguro: TODO giro gana algo (sin "no premio"), sin efectivo, giros pagados con PUNTOS
 * (nunca con pesos), sorteo server-side con CSPRNG (node:crypto.randomInt, no Math.random),
 * y EV por giro < costo en ARS (ventaja de la casa: la ruleta consume pasivo). Kill-switch por
 * jurisdicción. Aplicar el premio a un turno (descuento real) = Paso 5.
 */
@Injectable()
export class WheelService {
  private readonly logger = new Logger(WheelService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private get cfg(): WheelConfig {
    return this.config.get<WheelConfig>('gamification.wheel')!;
  }

  private get pointValueArs(): number {
    return this.config.get<number>('gamification.pointValueArs') ?? 4;
  }

  private prizes(): WheelPrize[] {
    return DEFAULT_WHEEL_PRIZES;
  }

  /** EV por giro en ARS = Σ(peso·valor)/Σpeso. Debe ser < costo del giro en ARS. */
  expectedValueArs(): number {
    const prizes = this.prizes();
    const totalWeight = prizes.reduce((a, p) => a + p.weight, 0);
    const weighted = prizes.reduce((a, p) => a + p.weight * p.prizeValueArs, 0);
    return totalWeight > 0 ? weighted / totalWeight : 0;
  }

  async spin(userId: string) {
    const cfg = this.cfg;
    if (!cfg.enabled || cfg.jurisdictionAllowlist.length === 0) {
      // Kill-switch: deshabilitada globalmente o sin jurisdicciones habilitadas.
      throw new ForbiddenException('La ruleta no está habilitada');
    }
    const client = await this.requireClient(userId);
    const cost = cfg.spinCostPoints;

    // Guardia defensiva de economía: la casa debe tener ventaja.
    const costArs = cost * this.pointValueArs;
    if (this.expectedValueArs() >= costArs) {
      this.logger.warn(
        `Ruleta: EV ${this.expectedValueArs()} ARS >= costo ${costArs} ARS — revisar tabla de premios`,
      );
    }

    const prize = this.draw();

    const spin = await this.prisma.$transaction(async (tx) => {
      // 1) Intentar un giro gratis (availableSpins) por CAS.
      const usedFree = await tx.clientProfile.updateMany({
        where: { id: client.id, availableSpins: { gt: 0 } },
        data: { availableSpins: { decrement: 1 } },
      });
      let usedPoints = false;
      if (usedFree.count !== 1) {
        // 2) Si no hay giros gratis, gastar puntos (CAS anti-overspend).
        const dec = await tx.clientProfile.updateMany({
          where: { id: client.id, pointsBalance: { gte: cost } },
          data: { pointsBalance: { decrement: cost } },
        });
        if (dec.count !== 1) {
          return null;
        }
        const updated = await tx.clientProfile.findUnique({
          where: { id: client.id },
          select: { pointsBalance: true },
        });
        await tx.pointsTransaction.create({
          data: {
            clientId: client.id,
            pointsDelta: -cost,
            reason: 'WHEEL_SPIN',
            balanceAfter: updated!.pointsBalance,
          },
        });
        usedPoints = true;
      }
      const created = await tx.wheelSpin.create({
        data: {
          clientId: client.id,
          pointsCost: usedPoints ? cost : 0,
          prizeLabel: prize.label,
          prizeType: prize.prizeType,
          prizeValue: prize.prizeValueArs.toFixed(2),
        },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'WHEEL_SPUN',
          entityType: 'WheelSpin',
          entityId: created.id,
          after: { prize: prize.label, usedPoints },
        },
        tx,
      );
      return created;
    });

    if (!spin) {
      throw new BadRequestException('No tenés giros disponibles ni puntos suficientes');
    }
    // TODO Paso 5: convertir el premio en un descuento aplicable a un turno (financiado de la
    // comisión). Por ahora queda registrado en WheelSpin.
    await this.notifications.notify({
      userId,
      type: 'GENERIC',
      title: '🎉 Giraste la ruleta',
      body: `Ganaste: ${prize.label}.`,
      relatedEntity: 'WheelSpin',
      relatedId: spin.id,
    });
    return {
      id: spin.id,
      prizeLabel: spin.prizeLabel,
      prizeType: spin.prizeType,
      prizeValue: spin.prizeValue,
    };
  }

  /** Sorteo ponderado con CSPRNG (unbiased). Todo giro devuelve un premio real. */
  private draw(): WheelPrize {
    const prizes = this.prizes();
    const total = prizes.reduce((a, p) => a + p.weight, 0);
    const r = randomInt(0, total); // [0, total)
    let acc = 0;
    for (const p of prizes) {
      acc += p.weight;
      if (r < acc) {
        return p;
      }
    }
    return prizes[prizes.length - 1];
  }

  private async requireClient(userId: string): Promise<ClientProfile> {
    const client = await this.prisma.clientProfile.findUnique({ where: { userId } });
    if (!client) {
      throw new ForbiddenException('No tenés perfil de cliente');
    }
    return client;
  }
}
