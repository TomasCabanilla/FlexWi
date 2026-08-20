import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { EMAIL_PROVIDER } from '../../src/notifications/ports/email.port';
import { StubEmailProvider } from '../../src/notifications/adapters/stub/stub-email.provider';
import { createTestApp } from '../utils/create-test-app';

/**
 * Verifica que las defensas agregadas tras el security review FUNCIONAN, no solo que existen:
 * invalidación por tokenVersion, lockout anti-fuerza-bruta y los guards anti-escalada de ADMIN.
 */
describe('Auth security hardening (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  let mailer: StubEmailProvider;
  const password = 'Contrasena123';

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();
    mailer = app.get<StubEmailProvider>(EMAIL_PROVIDER);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  const registerAndLogin = async (email: string) => {
    await request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Seg', lastName: 'Test' })
      .expect(201);
    const res = await request(http).post('/auth/login').send({ email, password }).expect(200);
    return res.body as { accessToken: string; refreshToken: string };
  };

  it('tokenVersion: tras reset de password, el access token VIEJO queda inválido', async () => {
    const email = `tv-${Date.now()}@flexwi.test`;
    const { accessToken } = await registerAndLogin(email);

    // el token viejo funciona ahora
    await request(http).get('/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(200);

    // reset de password (bumpea tokenVersion)
    await request(http).post('/auth/request-password-reset').send({ email }).expect(200);
    const msg = [...mailer.getOutbox()]
      .reverse()
      .find((m) => m.to === email && m.subject.includes('Restablecé'));
    const token = /reset\?token=([A-Za-z0-9_-]+)/.exec(msg!.html)![1];
    await request(http)
      .post('/auth/reset-password')
      .send({ token, newPassword: 'OtraClave789' })
      .expect(200);

    // el access token viejo ahora es rechazado (revocación efectiva, sin esperar al exp)
    await request(http).get('/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(401);
  });

  it('lockout: tras 5 logins fallidos, ni la password correcta entra', async () => {
    const email = `lock-${Date.now()}@flexwi.test`;
    await request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Lock', lastName: 'Test' })
      .expect(201);

    for (let i = 0; i < 5; i += 1) {
      await request(http)
        .post('/auth/login')
        .send({ email, password: 'Incorrecta999' })
        .expect(401);
    }
    // password correcta, pero la cuenta está bloqueada → sigue 401 (genérico, sin revelar lock)
    await request(http).post('/auth/login').send({ email, password }).expect(401);

    const user = await prisma.user.findUnique({ where: { email } });
    expect(user!.lockedUntil).not.toBeNull();
    expect(user!.failedLoginCount).toBeGreaterThanOrEqual(5);
  });

  it('no se puede solicitar el rol ADMIN por la API (400)', async () => {
    const email = `noadmin-${Date.now()}@flexwi.test`;
    const { accessToken } = await registerAndLogin(email);
    await request(http)
      .post('/users/me/roles')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ role: 'ADMIN' })
      .expect(400);
  });

  it('un admin no puede aprobar su PROPIA solicitud de rol (403)', async () => {
    const email = `selfapprove-${Date.now()}@flexwi.test`;
    const { accessToken } = await registerAndLogin(email);
    const user = await prisma.user.findUnique({ where: { email } });
    // hacerlo admin
    await prisma.userRoleAssignment.create({
      data: { userId: user!.id, role: 'ADMIN', status: 'APPROVED', approvedAt: new Date() },
    });
    // el admin solicita PROFESSIONAL para sí mismo (queda PENDING)
    await request(http)
      .post('/users/me/roles')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ role: 'PROFESSIONAL' })
      .expect(201);
    const assignment = await prisma.userRoleAssignment.findFirst({
      where: { userId: user!.id, role: 'PROFESSIONAL' },
    });
    // intenta auto-aprobarse → 403
    await request(http)
      .post(`/users/role-assignments/${assignment!.id}/approve`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
  });
});
