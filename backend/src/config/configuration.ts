/**
 * Configuración tipada y agrupada en namespaces. Se carga vía
 * ConfigModule.forRoot({ load: [configuration] }) y se accede con
 * configService.get('jwt.accessSecret', { infer: true }), etc.
 *
 * Los valores ya fueron validados/coercionados por validateEnv (env.validation.ts);
 * acá sólo los agrupamos para inyección limpia.
 */
export const configuration = () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),

  database: {
    url: process.env.DATABASE_URL as string,
  },

  app: {
    baseUrl: process.env.APP_BASE_URL ?? 'http://localhost:3000',
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET as string,
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET as string,
    refreshTtl: process.env.JWT_REFRESH_TTL ?? '30d',
    issuer: 'flexwi',
    audience: 'flexwi-api',
  },

  authTokenPepper: process.env.AUTH_TOKEN_PEPPER as string,

  argon2: {
    memoryCost: parseInt(process.env.ARGON2_MEMORY_COST ?? '19456', 10),
    timeCost: parseInt(process.env.ARGON2_TIME_COST ?? '2', 10),
    parallelism: parseInt(process.env.ARGON2_PARALLELISM ?? '1', 10),
  },

  cors: {
    origins: (process.env.CORS_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  },

  throttle: {
    ttl: parseInt(process.env.THROTTLE_TTL ?? '60', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT ?? '120', 10),
  },

  mp: {
    accessToken: process.env.MP_ACCESS_TOKEN as string,
    clientId: process.env.MP_CLIENT_ID as string,
    clientSecret: process.env.MP_CLIENT_SECRET as string,
    webhookSecret: process.env.MP_WEBHOOK_SECRET as string,
    platformFeeDefault: parseFloat(process.env.MP_PLATFORM_FEE_DEFAULT ?? '0.15'),
    // Fase 2: User singleton cuya PaymentSellerAccount es la cuenta MP pagadora del rebate de
    // alquiler (plataforma→pro). Sin esto, la redención queda apagada (fail-closed).
    platformUserId: process.env.PLATFORM_USER_ID,
  },

  encryption: {
    key: process.env.ENCRYPTION_KEY as string,
    keyId: process.env.ENCRYPTION_KEY_ID ?? 'v1',
  },

  storage: {
    provider: (process.env.STORAGE_PROVIDER ?? 's3') as 's3' | 'r2',
    bucket: process.env.STORAGE_BUCKET as string,
    region: process.env.STORAGE_REGION ?? 'us-east-1',
    accessKeyId: process.env.STORAGE_ACCESS_KEY_ID as string,
    secretAccessKey: process.env.STORAGE_SECRET_ACCESS_KEY as string,
    endpoint: process.env.STORAGE_ENDPOINT || undefined,
    signedUrlTtlSeconds: parseInt(process.env.SIGNED_URL_TTL_SECONDS ?? '300', 10),
  },

  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID ?? '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL ?? '',
    privateKey: (process.env.FIREBASE_PRIVATE_KEY ?? '').replace(/\\n/g, '\n'),
  },

  defaultTimezone: process.env.DEFAULT_TIMEZONE ?? 'America/Argentina/Buenos_Aires',

  // PROVISORIO — a confirmar por chat (CLAUDE.md §10)
  booking: {
    proResponseTtlMin: parseInt(process.env.APPT_PRO_RESPONSE_TTL_MIN ?? '30', 10),
    clientResponseTtlMin: parseInt(process.env.APPT_CLIENT_RESPONSE_TTL_MIN ?? '15', 10),
    holdTtlMinutes: parseInt(process.env.HOLD_TTL_MINUTES ?? '15', 10),
    maxRenegotiationRounds: parseInt(process.env.APPT_MAX_RENEGOTIATION_ROUNDS ?? '3', 10),
    expireHoldsCron: process.env.EXPIRE_HOLDS_CRON ?? '*/1 * * * *',
    autoCheckoutCron: process.env.AUTO_CHECKOUT_CRON ?? '*/5 * * * *',
    remindersCron: process.env.REMINDERS_CRON ?? '*/5 * * * *',
  },

  rentalPlatformFeeRate: parseFloat(process.env.RENTAL_PLATFORM_FEE_RATE ?? '0'),

  // PROVISORIO — a confirmar por chat (CLAUDE.md §10)
  notifications: {
    // Minutos antes del turno para disparar cada recordatorio (PUSH). Default: 24h y 2h.
    reminderOffsetsMin: (process.env.REMINDER_OFFSETS_MIN ?? '1440,120')
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0),
  },

  // Gamificación (Paso 7). Diseño fundamentado en research (ver HANDOFF §Paso 7).
  // TODOS los valores son PROVISORIO/configurables. El descuento por fidelidad se financia
  // de la comisión de FlexWi (NUNCA del pago al profesional); el tope de give-back garantiza
  // que la toma neta no baje de comisión*(1-givebackRatio). Los puntos son un pasivo: se
  // acreditan SOLO en turnos COMPLETED y vencen por inactividad.
  gamification: {
    // Ganar: 1 punto por cada ARS `earnDivisorArs` de servicio completado.
    earnDivisorArs: parseFloat(process.env.GAMI_EARN_DIVISOR_ARS ?? '100'),
    // Valor de canje: 1 punto = `pointValueArs` ARS de descuento (decisión: ~4%).
    pointValueArs: parseFloat(process.env.GAMI_POINT_VALUE_ARS ?? '4'),
    // Multiplicador de puntos por nivel.
    tierMultipliers: {
      BRONZE: parseFloat(process.env.GAMI_MULT_BRONZE ?? '1.0'),
      SILVER: parseFloat(process.env.GAMI_MULT_SILVER ?? '1.15'),
      GOLD: parseFloat(process.env.GAMI_MULT_GOLD ?? '1.3'),
      PLATINUM: parseFloat(process.env.GAMI_MULT_PLATINUM ?? '1.5'),
    },
    // Umbrales de nivel por turnos completados en los últimos 12 meses (BRONZE = 0).
    tierThresholds: {
      SILVER: parseInt(process.env.GAMI_TIER_SILVER ?? '3', 10),
      GOLD: parseInt(process.env.GAMI_TIER_GOLD ?? '8', 10),
      PLATINUM: parseInt(process.env.GAMI_TIER_PLATINUM ?? '20', 10),
    },
    // Anti-abuso.
    minEarnableTicketArs: parseFloat(process.env.GAMI_MIN_TICKET_ARS ?? '2000'),
    maxEarningApptsPerDay: parseInt(process.env.GAMI_MAX_EARN_PER_DAY ?? '3', 10),
    monthlyEarnCapPoints: parseInt(process.env.GAMI_MONTHLY_EARN_CAP ?? '30000', 10),
    noShowEarnBlockCount: parseInt(process.env.GAMI_NO_SHOW_BLOCK ?? '5', 10),
    // Pasivo: vencimiento de puntos por inactividad + breakage para reportes.
    pointsExpiryMonths: parseInt(process.env.GAMI_POINTS_EXPIRY_MONTHS ?? '12', 10),
    redemptionExpiryDays: parseInt(process.env.GAMI_REDEMPTION_EXPIRY_DAYS ?? '60', 10),
    breakagePct: parseFloat(process.env.GAMI_BREAKAGE_PCT ?? '0.25'),
    // Tope duro: el descuento de fidelidad por turno ≤ comisión * givebackRatio.
    maxGivebackRatio: parseFloat(process.env.GAMI_MAX_GIVEBACK_RATIO ?? '0.5'),
    // Ruleta: APAGADA por default (riesgo legal AR — requiere sign-off de abogado).
    wheel: {
      enabled: (process.env.GAMI_WHEEL_ENABLED ?? 'false') === 'true',
      spinCostPoints: parseInt(process.env.GAMI_WHEEL_SPIN_COST ?? '200', 10),
      // Jurisdicciones (provincias) habilitadas. Vacío = ninguna (kill-switch).
      jurisdictionAllowlist: (process.env.GAMI_WHEEL_JURISDICTIONS ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
  },

  // No-show / cancelación (Paso 5, RESUELTO por chat 2026-07-21; PROVISORIO/configurable).
  // Filosofía: prevenir (recordatorios) > perdonar la 1ª falta > escalar en el reincidente >
  // SIEMPRE con tope. La penalidad se financia del cliente (captura parcial de su autorización)
  // y NO lleva comisión de plataforma (compensa al profesional, no es ingreso). REQUIERE
  // consentimiento explícito pre-autorización + excepción de fuerza mayor + sign-off legal AR.
  noShow: {
    penaltyPct: parseFloat(process.env.NOSHOW_PENALTY_PCT ?? '0.50'), // 50% del servicio (no-show)
    lateCancelPct: parseFloat(process.env.NOSHOW_LATE_CANCEL_PCT ?? '0.25'), // 25% si cancela <24h
    freeCancelHours: parseInt(process.env.NOSHOW_FREE_CANCEL_HOURS ?? '24', 10), // ≥24h = gratis
    // Penalidad = acotar(pct × servicio, entre floorRentalMult × alquiler y capRentalMult × alquiler).
    // TODO atado al ALQUILER del bloque → se ajusta solo a la inflación y escala con el asiento
    // (no hay número fijo en ARS que envejezca). Confirmado por chat 2026-07-21: piso 2×, techo 4×.
    floorRentalMult: parseFloat(process.env.NOSHOW_FLOOR_RENTAL_MULT ?? '2'),
    capRentalMult: parseFloat(process.env.NOSHOW_CAP_RENTAL_MULT ?? '4'),
    forgiveFirstPer12mo: (process.env.NOSHOW_FORGIVE_FIRST ?? 'true') === 'true', // 1ª falta perdonada
    prepayAfterCount: parseInt(process.env.NOSHOW_PREPAY_AFTER ?? '3', 10), // 3ª falta → prepago total
    graceMinutes: parseInt(process.env.NOSHOW_GRACE_MIN ?? '15', 10), // gracia desde el inicio
    // Comisión sobre la penalidad = 0 por diseño (no configurable).
  },

  // Premios de PROFESIONALES (Paso 7-bis, estilo Uber; RESUELTO por chat 2026-07-21, PROVISORIO).
  // 4 niveles + créditos de alquiler acuñados de la COMISIÓN que el pro genera, acotados → SIEMPRE
  // rentable: la toma neta nunca baja de (1-maxGivebackRatio)×comisión. NO se baja la comisión.
  // Ver memory/flexwi-pro-rewards.md. Fase 1 = niveles+perks+acuñar+display (no mueve plata).
  proRewards: {
    enabled: (process.env.REWARD_ENABLED ?? 'true') === 'true',
    redemptionEnabled: (process.env.REWARD_REDEMPTION_ENABLED ?? 'false') === 'true', // Fase 2
    maxGivebackRatio: parseFloat(process.env.REWARD_MAX_GIVEBACK_RATIO ?? '0.20'), // cap (piso 12%)
    // Tasa de acuñación por nivel (≤ maxGivebackRatio). BRONZE = 0.
    grantRates: {
      BRONZE: 0,
      SILVER: parseFloat(process.env.REWARD_GRANT_RATE_SILVER ?? '0.10'),
      GOLD: parseFloat(process.env.REWARD_GRANT_RATE_GOLD ?? '0.15'),
      PLATINUM: parseFloat(process.env.REWARD_GRANT_RATE_PLATINUM ?? '0.20'),
    },
    // Umbrales de nivel (turnos completados en ventana móvil 90d) + rating mínimo.
    tierApptThresholds: {
      SILVER: parseInt(process.env.REWARD_TIER_SILVER_APPTS ?? '15', 10),
      GOLD: parseInt(process.env.REWARD_TIER_GOLD_APPTS ?? '30', 10),
      PLATINUM: parseInt(process.env.REWARD_TIER_PLATINUM_APPTS ?? '50', 10),
    },
    tierRatingThresholds: {
      SILVER: parseFloat(process.env.REWARD_TIER_SILVER_RATING ?? '4.6'),
      GOLD: parseFloat(process.env.REWARD_TIER_GOLD_RATING ?? '4.8'),
      PLATINUM: parseFloat(process.env.REWARD_TIER_PLATINUM_RATING ?? '4.8'),
    },
    // Gate para ACUÑAR (gastar solo en supply de alto LTV): verificado + rating + reviews.
    eligibilityMinRating: parseFloat(process.env.REWARD_ELIGIBILITY_MIN_RATING ?? '4.5'),
    eligibilityMinReviews: parseInt(process.env.REWARD_ELIGIBILITY_MIN_REVIEWS ?? '20', 10),
    creditExpiryDays: parseInt(process.env.REWARD_CREDIT_EXPIRY_DAYS ?? '90', 10),
    tierWindowDays: parseInt(process.env.REWARD_TIER_WINDOW_DAYS ?? '90', 10),
    breakagePct: parseFloat(process.env.REWARD_BREAKAGE_PCT ?? '0.25'),
    // Fase 2 (redención). El tope por-reserva garantiza que el pro paga ≥(1-cap) del alquiler de su
    // bolsillo → el crédito nunca cubre el bloque entero. La rentabilidad global ya está garantizada
    // en la ACUÑACIÓN (maxGivebackRatio) → NO hay cap mensual (sería redundante y vararía créditos
    // legítimos de meses previos; ver diseño Fase 2). minSubsidyAmount evita gastar fee de payout en centavos.
    perRedemptionCapPct: parseFloat(process.env.REWARD_PER_REDEMPTION_CAP_PCT ?? '0.50'),
    minSubsidyAmount: process.env.REWARD_MIN_SUBSIDY_AMOUNT ?? '1.00',
  },
});

export type AppConfig = ReturnType<typeof configuration>;
