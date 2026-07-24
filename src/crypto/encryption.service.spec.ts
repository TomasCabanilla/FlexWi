import { ConfigService } from '@nestjs/config';
import { EncryptionService } from './encryption.service';

describe('EncryptionService', () => {
  const key = `base64:${Buffer.alloc(32, 7).toString('base64')}`;
  const config = {
    get: (k: string) =>
      k === 'encryption.key' ? key : k === 'encryption.keyId' ? 'v1' : undefined,
  } as unknown as ConfigService;
  const svc = new EncryptionService(config);

  it('round-trip: decrypt(encrypt(x)) === x', () => {
    const plaintext = 'mp-access-token-super-secreto';
    const ct = svc.encrypt(plaintext);
    expect(ct).not.toContain(plaintext);
    expect(svc.decrypt(ct)).toBe(plaintext);
  });

  it('IV aleatorio: dos cifrados del mismo texto difieren', () => {
    expect(svc.encrypt('x')).not.toBe(svc.encrypt('x'));
  });

  it('rechaza un ciphertext manipulado (auth tag GCM)', () => {
    const ct = svc.encrypt('dato');
    const tampered = ct.slice(0, -4) + 'AAAA';
    expect(() => svc.decrypt(tampered)).toThrow();
  });

  it('rechaza una clave que no sea de 32 bytes', () => {
    const badConfig = {
      get: (k: string) => (k === 'encryption.key' ? 'base64:c2hvcnQ=' : 'v1'),
    } as unknown as ConfigService;
    expect(() => new EncryptionService(badConfig)).toThrow(/32 bytes/);
  });
});
