import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';

/**
 * Hashing de contraseñas con argon2id (CLAUDE.md §4 — nunca texto plano, nunca bcrypt).
 * Parámetros de costo configurables por entorno (ARGON2_*).
 */
@Injectable()
export class PasswordService {
  private readonly options: argon2.Options;

  constructor(config: ConfigService) {
    this.options = {
      type: argon2.argon2id,
      memoryCost: config.get<number>('argon2.memoryCost') ?? 19_456,
      timeCost: config.get<number>('argon2.timeCost') ?? 2,
      parallelism: config.get<number>('argon2.parallelism') ?? 1,
    };
  }

  hash(plain: string): Promise<string> {
    return argon2.hash(plain, this.options);
  }

  /** Verifica sin lanzar: devuelve false ante hash inválido o no-match. */
  async verify(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  /**
   * Trabajo "señuelo" para igualar el tiempo de respuesta cuando el usuario no existe
   * (mitiga enumeración por timing en login). Corre un argon2id real con los mismos
   * parámetros de costo, así el timing del camino "no existe" ≈ "existe".
   */
  async dummyVerify(plain: string): Promise<void> {
    await argon2.hash(plain, this.options).catch(() => undefined);
  }
}
