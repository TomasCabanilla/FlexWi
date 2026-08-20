import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { GamificationModule } from '../gamification/gamification.module';
import { PaymentsModule } from '../payments/payments.module';
import { ProRewardsModule } from '../pro-rewards/pro-rewards.module';
import { AutoCheckoutJob } from './auto-checkout.job';
import { ExpireHoldsJob } from './expire-holds.job';
import { GamificationJob } from './gamification.job';
import { ProRewardsJob } from './pro-rewards.job';
import { RefreshMpTokenJob } from './refresh-mp-token.job';
import { RemindersJob } from './reminders.job';

/**
 * Jobs programados (@nestjs/schedule). expire-holds/auto-checkout usan los services de
 * BookingModule; reminders usa NotificationsService (global); gamification usa GamificationModule.
 * Ninguno corre en NODE_ENV=test. refresh-mp-token queda stub hasta Paso 5.
 */
@Module({
  imports: [BookingModule, GamificationModule, PaymentsModule, ProRewardsModule],
  providers: [
    ExpireHoldsJob,
    AutoCheckoutJob,
    GamificationJob,
    ProRewardsJob,
    RefreshMpTokenJob,
    RemindersJob,
  ],
})
export class JobsModule {}
