import { ConfigService } from '@nestjs/config';
import { PasswordService } from './password.service';

describe('PasswordService (argon2id)', () => {
  const config = { get: () => undefined } as unknown as ConfigService;
  const svc = new PasswordService(config);

  it('hashea con argon2id y verifica correctamente', async () => {
    const hash = await svc.hash('clave-super-segura-123');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await svc.verify(hash, 'clave-super-segura-123')).toBe(true);
    expect(await svc.verify(hash, 'otra-clave')).toBe(false);
  });

  it('verify no lanza ante un hash inválido', async () => {
    await expect(svc.verify('no-es-un-hash', 'x')).resolves.toBe(false);
  });
});
