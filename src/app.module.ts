import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

// Infraestructura
import { AppConfigModule } from './config/config.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuditModule } from './common/audit/audit.module';
import { CryptoModule } from './crypto/crypto.module';
import { StorageModule } from './storage/storage.module';
import { PaymentsModule } from './payments/payments.module';
import { NotificationsModule } from './notifications/notifications.module';
import { JobsModule } from './jobs/jobs.module';
import { HealthModule } from './health/health.module';

// Dominio (stubs en Step 0; se construyen en su Paso)
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CatalogModule } from './catalog/catalog.module';
import { ProfessionalsModule } from './professionals/professionals.module';
import { VenuesModule } from './venues/venues.module';
import { SpacesModule } from './spaces/spaces.module';
import { AvailabilityModule } from './availability/availability.module';
import { BookingModule } from './booking/booking.module';
import { GamificationModule } from './gamification/gamification.module';
import { ProRewardsModule } from './pro-rewards/pro-rewards.module';
import { PromotionsModule } from './promotions/promotions.module';
import { ReviewsModule } from './reviews/reviews.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AdminModule } from './admin/admin.module';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: (config.get<number>('throttle.ttl') ?? 60) * 1000, // v5: ttl en ms
            limit: config.get<number>('throttle.limit') ?? 120,
          },
        ],
        // En e2e se desactiva el rate-limit (los tests funcionales no deben chocar con
        // los límites por-ruta). En dev/prod siempre activo.
        skipIf: () => config.get<string>('nodeEnv') === 'test',
      }),
    }),

    // Infraestructura (puertos/adaptadores)
    AuditModule,
    CryptoModule,
    StorageModule,
    PaymentsModule,
    NotificationsModule,
    JobsModule,
    HealthModule,

    // Dominio
    AuthModule,
    UsersModule,
    CatalogModule,
    ProfessionalsModule,
    VenuesModule,
    SpacesModule,
    AvailabilityModule,
    BookingModule,
    GamificationModule,
    ProRewardsModule,
    PromotionsModule,
    ReviewsModule,
    AnalyticsModule,
    AdminModule,
  ],
  providers: [
    // Rate limiting global (CLAUDE.md §4). @Public/@SkipThrottle exime endpoints puntuales.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
