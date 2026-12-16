import { describe, it, expect } from 'vitest';
import { randomBytes } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { EncryptionService } from './encryption.service';

function makeConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('EncryptionService (Unit)', () => {
  const keyV1 = randomBytes(32).toString('base64');
  const keyV2 = randomBytes(32).toString('base64');

  it('encrypts and decrypts UTF-8 strings with AES-256-GCM and random IV', () => {
    const svc = new EncryptionService(
      makeConfig({ ENCRYPTION_KEY: keyV2, ENCRYPTION_KEY_ID: 'v2' }),
    );
    svc.onModuleInit();

    const plaintext = 'O‘tkir bronxit, allergiya: penitsillin — ремиссия';
    const c1 = svc.encrypt(plaintext);
    const c2 = svc.encrypt(plaintext);

    expect(c1).toMatch(/^enc:v2:/);
    expect(c2).toMatch(/^enc:v2:/);
    expect(c1).not.toBe(c2);
    expect(svc.decrypt(c1)).toBe(plaintext);
    expect(svc.decrypt(c2)).toBe(plaintext);
    expect(svc.isEncryptedWithCurrentKey(c1)).toBe(true);
  });

  it('handles nullable values gracefully', () => {
    const svc = new EncryptionService(
      makeConfig({ ENCRYPTION_KEY: keyV2, ENCRYPTION_KEY_ID: 'v2' }),
    );
    svc.onModuleInit();

    expect(svc.encryptNullable(null)).toBeNull();
    expect(svc.encryptNullable('')).toBe('');
    expect(svc.decryptNullable(null)).toBeNull();
    expect(svc.decryptNullable('oddiy matn')).toBe('oddiy matn');

    const enc = svc.encryptNullable('gipertoniya')!;
    expect(svc.decryptNullable(enc)).toBe('gipertoniya');
  });

  it('throws on startup if ENCRYPTION_KEY or ENCRYPTION_KEY_ID is missing or invalid', () => {
    const missingKey = new EncryptionService(
      makeConfig({ ENCRYPTION_KEY_ID: 'v1' }),
    );
    expect(() => missingKey.onModuleInit()).toThrow(/ENCRYPTION_KEY/);

    const missingId = new EncryptionService(
      makeConfig({ ENCRYPTION_KEY: keyV1 }),
    );
    expect(() => missingId.onModuleInit()).toThrow(/ENCRYPTION_KEY_ID/);

    const shortKey = new EncryptionService(
      makeConfig({
        ENCRYPTION_KEY: randomBytes(16).toString('base64'),
        ENCRYPTION_KEY_ID: 'v1',
      }),
    );
    expect(() => shortKey.onModuleInit()).toThrow(/32 bayt/);

    const badBase64 = new EncryptionService(
      makeConfig({
        ENCRYPTION_KEY: 'not-valid-base64!@#$',
        ENCRYPTION_KEY_ID: 'v1',
      }),
    );
    expect(() => badBase64.onModuleInit()).toThrow(/base64/);
  });

  it('rejects tampered ciphertext or auth tag', () => {
    const svc = new EncryptionService(
      makeConfig({ ENCRYPTION_KEY: keyV2, ENCRYPTION_KEY_ID: 'v2' }),
    );
    svc.onModuleInit();

    const encrypted = svc.encrypt('maxfiy tashxis');
    const parts = encrypted.split(':');
    const tamperedData = Buffer.from(parts[4], 'base64');
    tamperedData[0] = tamperedData[0] ^ 0xff;
    parts[4] = tamperedData.toString('base64');

    expect(() => svc.decrypt(parts.join(':'))).toThrow();
  });

  it('supports key rotation: reads with previous key and re-encrypts with current key', () => {
    const oldSvc = new EncryptionService(
      makeConfig({ ENCRYPTION_KEY: keyV1, ENCRYPTION_KEY_ID: 'v1' }),
    );
    oldSvc.onModuleInit();
    const legacyPayload = oldSvc.encrypt('eski tashxis yozuvi');
    expect(legacyPayload.startsWith('enc:v1:')).toBe(true);

    const rotatedSvc = new EncryptionService(
      makeConfig({
        ENCRYPTION_KEY: keyV2,
        ENCRYPTION_KEY_ID: 'v2',
        ENCRYPTION_PREVIOUS_KEYS: `v1:${keyV1}`,
      }),
    );
    rotatedSvc.onModuleInit();

    expect(rotatedSvc.isEncryptedWithCurrentKey(legacyPayload)).toBe(false);
    expect(rotatedSvc.decrypt(legacyPayload)).toBe('eski tashxis yozuvi');

    const reEncrypted = rotatedSvc.rotateCiphertext(legacyPayload);
    expect(reEncrypted.startsWith('enc:v2:')).toBe(true);
    expect(rotatedSvc.isEncryptedWithCurrentKey(reEncrypted)).toBe(true);
    expect(rotatedSvc.decrypt(reEncrypted)).toBe('eski tashxis yozuvi');

    expect(rotatedSvc.rotateCiphertext(reEncrypted)).toBe(reEncrypted);
  });
});

