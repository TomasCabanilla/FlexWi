import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { EMAIL_PROVIDER } from '../../src/notifications/ports/email.port';
import { StubEmailProvider } from '../../src/notifications/adapters/stub/stub-email.provider';
import { createTestApp } from '../utils/create-test-app';

describe('Auth & Users (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  let mailer: StubEmailProvider;

  const stamp = Date.now();
  const email = `user-${stamp}@flexwi.test`;
  const password = 'Contrasena123';
  let accessToken: string;
  let refreshToken: string;

  const tokenFrom = (subjectIncludes: string, pattern: RegExp): string => {
    const msg = [...mailer.getOutbox()]
      .reverse()
      .find((m) => m.to === email && m.subject.includes(subjectIncludes));
    expect(msg).toBeDefined();
    const match = pattern.exec(msg!.html);
    expect(match).not.toBeNull();
    return match![1];
  };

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

  // ---------------- registro ----------------

  it('register → 201 genérico, password hasheada con argon2id', async () => {
    const res = await request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Ana', lastName: 'Gómez' })
      .expect(201);
    expect(res.body.message).toBeDefined();

    const user = await prisma.user.findUnique({ where: { email } });
    expect(user).toBeTruthy();
    expect(user!.passwordHash).not.toBe(password);
    expect(user!.passwordHash!.startsWith('$argon2id$')).toBe(true);
  });

  it('register duplicado → 201 (anti-enumeración), no crea otro usuario', async () => {
    await request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'X', lastName: 'Y' })
      .expect(201);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it('register con password débil → 400', async () => {
    await request(http)
      .post('/auth/register')
      .send({
        email: `weak-${stamp}@flexwi.test`,
        password: 'corta',
        firstName: 'A',
        lastName: 'B',
      })
      .expect(400);
  });

  it('register con campo extra → 400 (forbidNonWhitelisted)', async () => {
    await request(http)
      .post('/auth/register')
      .send({
        email: `extra-${stamp}@flexwi.test`,
        password,
        firstName: 'A',
        lastName: 'B',
        isAdmin: true,
      })
      .expect(400);
  });

  // ---------------- login ----------------

  it('login con password incorrecta → 401 genérico', async () => {
    await request(http).post('/auth/login').send({ email, password: 'Incorrecta999' }).expect(401);
  });

  it('login con email inexistente → 401 (sin enumeración)', async () => {
    await request(http)
      .post('/auth/login')
      .send({ email: `nadie-${stamp}@flexwi.test`, password })
      .expect(401);
  });

  it('login correcto → 200 con tokens; refresh guardado solo como hash', async () => {
    const res = await request(http).post('/auth/login').send({ email, password }).expect(200);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).toBeDefined();
    expect(res.body.tokenType).toBe('Bearer');
    accessToken = res.body.accessToken;
    refreshToken = res.body.refreshToken;

    const sessions = await prisma.authSession.findMany({ where: { user: { email } } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0].refreshTokenHash).not.toBe(refreshToken);
    expect(sessions[0].familyId).toBeTruthy();
  });

  // ---------------- /me + auth guard ----------------

  it('GET /auth/me sin token → 401', async () => {
    await request(http).get('/auth/me').expect(401);
  });

  it('GET /auth/me con token → 200', async () => {
    const res = await request(http)
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(res.body.email).toBe(email);
    expect(res.body.activeRole).toBe('CLIENT');
  });

  // ---------------- refresh + reuse detection ----------------

  it('refresh rota tokens; reuse del refresh viejo → 401 y revoca la familia', async () => {
    const res = await request(http).post('/auth/refresh').send({ refreshToken }).expect(200);
    const newRefresh = res.body.refreshToken as string;
    expect(newRefresh).not.toBe(refreshToken);

    // reuse del refresh ya rotado → 401
    await request(http).post('/auth/refresh').send({ refreshToken }).expect(401);
    // por reuse, se revoca toda la familia: el refresh nuevo también queda inválido
    await request(http).post('/auth/refresh').send({ refreshToken: newRefresh }).expect(401);

    const re = await request(http).post('/auth/login').send({ email, password }).expect(200);
    accessToken = re.body.accessToken;
    refreshToken = re.body.refreshToken;
  });

  it('logout revoca el refresh', async () => {
    await request(http).post('/auth/logout').send({ refreshToken }).expect(204);
    await request(http).post('/auth/refresh').send({ refreshToken }).expect(401);

    const re = await request(http).post('/auth/login').send({ email, password }).expect(200);
    accessToken = re.body.accessToken;
    refreshToken = re.body.refreshToken;
  });

  // ---------------- verificación de email ----------------

  it('verifica email con el token del outbox → status ACTIVE', async () => {
    const token = tokenFrom('Verificá tu email', /verify\?token=([A-Za-z0-9_-]+)/);
    await request(http).post('/auth/verify-email').send({ token }).expect(200);

    const user = await prisma.user.findUnique({ where: { email } });
    expect(user!.emailVerifiedAt).not.toBeNull();
    expect(user!.status).toBe('ACTIVE');
  });

  // ---------------- reset de password ----------------

  it('reset de password: token del outbox, vieja falla, nueva funciona', async () => {
    await request(http).post('/auth/request-password-reset').send({ email }).expect(200);
    const token = tokenFrom('Restablecé tu contraseña', /reset\?token=([A-Za-z0-9_-]+)/);
    const newPassword = 'NuevaClave456';
    await request(http).post('/auth/reset-password').send({ token, newPassword }).expect(200);

    await request(http).post('/auth/login').send({ email, password }).expect(401);
    const re = await request(http)
      .post('/auth/login')
      .send({ email, password: newPassword })
      .expect(200);
    accessToken = re.body.accessToken;
  });

  // ---------------- gating por rol ----------------

  it('un rol no aprobado no accede; admin aprueba y entonces sí', async () => {
    // CLIENT no puede entrar a pro-only
    await request(http)
      .get('/users/pro-only')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);

    // solicita PROFESSIONAL → pendiente; sigue 403
    await request(http)
      .post('/users/me/roles')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ role: 'PROFESSIONAL' })
      .expect(201);
    await request(http)
      .get('/users/pro-only')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);

    const me = await prisma.user.findUnique({
      where: { email },
      include: { roleAssignments: true },
    });
    const assignment = me!.roleAssignments.find((r) => r.role === 'PROFESSIONAL')!;
    expect(assignment.status).toBe('PENDING');

    // crear admin (rol ADMIN aprobado directo en DB)
    const adminEmail = `admin-${stamp}@flexwi.test`;
    await request(http)
      .post('/auth/register')
      .send({ email: adminEmail, password, firstName: 'Ad', lastName: 'Min' })
      .expect(201);
    const admin = await prisma.user.findUnique({ where: { email: adminEmail } });
    await prisma.userRoleAssignment.create({
      data: { userId: admin!.id, role: 'ADMIN', status: 'APPROVED', approvedAt: new Date() },
    });
    const adminLogin = await request(http)
      .post('/auth/login')
      .send({ email: adminEmail, password })
      .expect(200);
    const adminToken = adminLogin.body.accessToken as string;

    // un no-admin no puede aprobar
    await request(http)
      .post(`/users/role-assignments/${assignment.id}/approve`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);

    // admin aprueba
    await request(http)
      .post(`/users/role-assignments/${assignment.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    // ahora sí: pro-only → 200
    await request(http)
      .get('/users/pro-only')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
  });
});
