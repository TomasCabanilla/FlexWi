import { INestApplication } from '@nestjs/common';
import { PrismaClient, UserRole } from '@prisma/client';
import request from 'supertest';
import { createTestApp } from '../utils/create-test-app';

describe('Perfiles & Catálogo (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaClient;
  const password = 'Contrasena123';
  let seq = 0;

  beforeAll(async () => {
    app = await createTestApp();
    http = app.getHttpServer();
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  /** Registra un usuario, le asigna (aprobado) el rol pedido y devuelve token. */
  const makeUser = async (role?: UserRole) => {
    seq += 1;
    const email = `p${seq}-${Date.now()}@flexwi.test`;
    await request(http)
      .post('/auth/register')
      .send({ email, password, firstName: 'Test', lastName: `User${seq}` })
      .expect(201);
    const user = await prisma.user.findUnique({ where: { email } });
    if (role && role !== UserRole.CLIENT) {
      await prisma.userRoleAssignment.create({
        data: { userId: user!.id, role, status: 'APPROVED', approvedAt: new Date() },
      });
    }
    const res = await request(http).post('/auth/login').send({ email, password }).expect(200);
    return { email, userId: user!.id, token: res.body.accessToken as string };
  };

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  // --------------------------------------------------------------- catálogo

  let categoryId: string;

  it('admin crea categoría; pública la lista; un no-admin no puede crear', async () => {
    const admin = await makeUser(UserRole.ADMIN);
    const client = await makeUser(UserRole.CLIENT);

    const created = await request(http)
      .post('/categories')
      .set(auth(admin.token))
      .send({ name: `Barbería ${seq}` })
      .expect(201);
    categoryId = created.body.id;
    expect(created.body.slug).toContain('barberia');

    const list = await request(http).get('/categories').expect(200);
    expect(list.body.some((c: { id: string }) => c.id === categoryId)).toBe(true);

    await request(http)
      .post('/categories')
      .set(auth(client.token))
      .send({ name: 'Hack' })
      .expect(403);

    // iconUrl con esquema peligroso → 400 (anti stored-XSS)
    await request(http)
      .post('/categories')
      .set(auth(admin.token))
      .send({ name: `Bad ${seq}`, iconUrl: 'javascript:alert(1)' })
      .expect(400);
  });

  // ----------------------------------------------------------- profesional

  let proSlug: string;
  let proServiceId: string;

  it('un CLIENT no puede crear perfil profesional (403)', async () => {
    const client = await makeUser(UserRole.CLIENT);
    await request(http).post('/professionals/me').set(auth(client.token)).send({}).expect(403);
  });

  it('profesional crea perfil, servicio y categoría; perfil público no expone PII', async () => {
    const pro = await makeUser(UserRole.PROFESSIONAL);

    const profile = await request(http)
      .post('/professionals/me')
      .set(auth(pro.token))
      .send({ displayName: 'Juan Corte', bio: 'Barbero con 10 años' })
      .expect(201);
    proSlug = profile.body.publicSlug;
    expect(proSlug).toBeTruthy();

    const service = await request(http)
      .post('/professionals/me/services')
      .set(auth(pro.token))
      .send({ name: 'Corte clásico', durationMin: 30, price: '5000.00', categoryId })
      .expect(201);
    proServiceId = service.body.id;

    await request(http)
      .put(`/professionals/me/categories/${categoryId}`)
      .set(auth(pro.token))
      .expect(200);

    // perfil público (sin auth): expone servicios/categorías pero NO userId ni contacto
    const pub = await request(http).get(`/professionals/${proSlug}`).expect(200);
    expect(pub.body.displayName).toContain('Test'); // nombre del user
    expect(pub.body.services).toHaveLength(1);
    expect(pub.body.userId).toBeUndefined();
    expect(pub.body.email).toBeUndefined();
    expect(pub.body.baseLatitude).toBeUndefined();

    const pubServices = await request(http).get(`/professionals/${proSlug}/services`).expect(200);
    expect(pubServices.body[0].name).toBe('Corte clásico');
  });

  it('autorización a nivel objeto: otro profesional no puede tocar mi servicio (403)', async () => {
    const pro2 = await makeUser(UserRole.PROFESSIONAL);
    await request(http)
      .post('/professionals/me')
      .set(auth(pro2.token))
      .send({ displayName: 'Otra Pro' })
      .expect(201);
    // pro2 intenta editar el servicio de pro1
    await request(http)
      .patch(`/professionals/me/services/${proServiceId}`)
      .set(auth(pro2.token))
      .send({ price: '1.00' })
      .expect(403);
  });

  // ------------------------------------------------------------------- KYC

  it('KYC: upload firmado, doc PENDING, la DB guarda fileKey (no URL pública), descarga firmada', async () => {
    const pro = await makeUser(UserRole.PROFESSIONAL);
    await request(http).post('/professionals/me').set(auth(pro.token)).send({}).expect(201);

    const up = await request(http)
      .post('/professionals/me/documents')
      .set(auth(pro.token))
      .send({ documentType: 'MATRICULA', contentType: 'image/png' })
      .expect(201);
    // POST firmado: url + fields (la policy ata Content-Type y tamaño)
    expect(up.body.upload.url).toMatch(/^https?:\/\//);
    expect(up.body.upload.fields).toBeDefined();
    expect(up.body.upload.fields['Content-Type']).toBe('image/png');
    expect(up.body.document.status).toBe('PENDING');

    // la DB guarda SOLO la fileKey, no una URL pública
    const docRow = await prisma.professionalDocument.findUnique({
      where: { id: up.body.document.id },
    });
    expect(docRow!.fileKey).not.toMatch(/^https?:\/\//);
    expect(docRow!.fileKey).toContain('kyc/professional/');

    const mine = await request(http)
      .get('/professionals/me/documents')
      .set(auth(pro.token))
      .expect(200);
    // la descarga es una URL FIRMADA (no pública): lleva firma X-Amz
    expect(mine.body[0].downloadUrl).toContain('X-Amz-Signature');

    // admin revisa y aprueba
    const admin = await makeUser(UserRole.ADMIN);
    const adminList = await request(http)
      .get('/professionals/admin/documents?status=PENDING')
      .set(auth(admin.token))
      .expect(200);
    expect(adminList.body.some((d: { id: string }) => d.id === up.body.document.id)).toBe(true);

    await request(http)
      .post(`/professionals/admin/documents/${up.body.document.id}/review`)
      .set(auth(admin.token))
      .send({ status: 'APPROVED' })
      .expect(201);

    // admin marca el perfil como verificado
    const proProfile = await prisma.professionalProfile.findFirst({
      where: { documents: { some: { id: up.body.document.id } } },
    });
    const validated = await request(http)
      .post(`/professionals/admin/${proProfile!.id}/validation`)
      .set(auth(admin.token))
      .send({ status: 'VERIFIED' })
      .expect(201);
    expect(validated.body.isVerified).toBe(true);
  });

  // ------------------------------------------------------ cliente y dueño

  it('cliente actualiza su perfil (fecha nac + ubicación ref)', async () => {
    const client = await makeUser(UserRole.CLIENT);
    const res = await request(http)
      .patch('/users/me/client-profile')
      .set(auth(client.token))
      .send({ birthdate: '1990-05-10', refLatitude: -34.6, refLongitude: -58.38 })
      .expect(200);
    expect(res.body.id).toBeTruthy();
  });

  it('dueño crea perfil y sube KYC; CUIT inválido → 400', async () => {
    const owner = await makeUser(UserRole.OWNER);
    await request(http)
      .post('/owners/me')
      .set(auth(owner.token))
      .send({ businessName: 'Mi Local', cuit: '20304050607' })
      .expect(201);

    await request(http)
      .post('/owners/me')
      .set(auth(owner.token))
      .send({ businessName: 'Dup', cuit: 'no-cuit' })
      .expect(400);

    const up = await request(http)
      .post('/owners/me/documents')
      .set(auth(owner.token))
      .send({ documentType: 'CONSTANCIA_AFIP', contentType: 'application/pdf' })
      .expect(201);
    expect(up.body.upload.url).toMatch(/^https?:\/\//);
    expect(up.body.upload.fields['Content-Type']).toBe('application/pdf');
  });
});
