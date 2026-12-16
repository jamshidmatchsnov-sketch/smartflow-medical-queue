import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const CIPHERTEXT_PREFIX = 'enc';
const IV_LENGTH = 12; // 96-bit GCM nonce
const KEY_BYTE_LENGTH = 32; // AES-256

@Injectable()
export class EncryptionService implements OnModuleInit {
  private currentKeyId!: string;
  private currentKey!: Buffer;
  private readonly keyRing = new Map<string, Buffer>();

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    this.initializeKeys();
  }

  public initializeKeys(): void {
    const rawKey = this.configService.get<string>('ENCRYPTION_KEY')?.trim();
    const rawKeyId = this.configService.get<string>('ENCRYPTION_KEY_ID')?.trim();

    if (!rawKeyId || !/^[a-zA-Z0-9_-]{1,32}$/.test(rawKeyId)) {
      throw new Error(
        'ENCRYPTION_KEY_ID .env da ko\'rsatilishi shart (1..32 ta harf/raqam/_/-)',
      );
    }

    if (!rawKey) {
      throw new Error('ENCRYPTION_KEY .env da ko\'rsatilishi shart (base64, 32 bayt)');
    }

    const decoded = this.decodeBase64Key(rawKey, 'ENCRYPTION_KEY');
    this.currentKeyId = rawKeyId;
    this.currentKey = decoded;
    this.keyRing.clear();
    this.keyRing.set(rawKeyId, decoded);

    // Eski kalitlarni yuklash (key rotation: eskisi bilan o'qish, yangisi bilan yozish)
    const prevRaw = this.configService.get<string>('ENCRYPTION_PREVIOUS_KEYS')?.trim();
    if (prevRaw) {
      if (prevRaw.startsWith('{')) {
        const parsed = JSON.parse(prevRaw) as Record<string, string>;
        for (const [kId, kVal] of Object.entries(parsed)) {
          if (kId && kVal && kId !== rawKeyId) {
            this.keyRing.set(kId, this.decodeBase64Key(kVal, `ENCRYPTION_PREVIOUS_KEYS[${kId}]`));
          }
        }
      } else {
        for (const pair of prevRaw.split(',').map((s) => s.trim()).filter(Boolean)) {
          const idx = pair.indexOf(':');
          if (idx <= 0) {
            throw new Error('ENCRYPTION_PREVIOUS_KEYS formati keyId:base64,... bo\'lishi kerak');
          }
          const kId = pair.slice(0, idx).trim();
          const kVal = pair.slice(idx + 1).trim();
          if (kId !== rawKeyId) {
            this.keyRing.set(kId, this.decodeBase64Key(kVal, `ENCRYPTION_PREVIOUS_KEYS[${kId}]`));
          }
        }
      }
    }
  }

  private decodeBase64Key(base64Key: string, label: string): Buffer {
    const normalized = base64Key.trim();
    if (!/^[A-Za-z0-9+/=]+$/.test(normalized)) {
      throw new Error(`${label} to'g'ri base64 formatida emas`);
    }
    const buf = Buffer.from(normalized, 'base64');
    if (buf.length !== KEY_BYTE_LENGTH) {
      throw new Error(
        `${label} dekodlanganda aniq ${KEY_BYTE_LENGTH} bayt bo'lishi shart (hozir: ${buf.length} bayt)`,
      );
    }
    return buf;
  }

  getCurrentKeyId(): string {
    if (!this.currentKeyId) this.initializeKeys();
    return this.currentKeyId;
  }

  encrypt(plaintext: string): string {
    if (!this.currentKey) this.initializeKeys();

    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv('aes-256-gcm', this.currentKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return [
      CIPHERTEXT_PREFIX,
      this.currentKeyId,
      iv.toString('base64'),
      authTag.toString('base64'),
      encrypted.toString('base64'),
    ].join(':');
  }

  decrypt(payload: string): string {
    if (!this.currentKey) this.initializeKeys();

    const parts = payload.split(':');
    if (parts.length !== 5 || parts[0] !== CIPHERTEXT_PREFIX) {
      throw new Error('Shifrlangan ma\'lumot formati noto\'g\'ri');
    }

    const [, keyId, ivB64, tagB64, dataB64] = parts;
    const key = this.keyRing.get(keyId);
    if (!key) {
      throw new Error(`Noma'lum shifrlash kaliti identifikatori: ${keyId}`);
    }

    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const ciphertext = Buffer.from(dataB64, 'base64');

    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  }

  encryptNullable(value?: string | null): string | null | undefined {
    if (value === undefined || value === null || value === '') return value;
    return this.encrypt(value);
  }

  decryptNullable(value?: string | null): string | null | undefined {
    if (value === undefined || value === null || value === '') return value;
    if (!value.startsWith(`${CIPHERTEXT_PREFIX}:`)) return value;
    return this.decrypt(value);
  }

  isEncryptedWithCurrentKey(payload: string): boolean {
    if (!this.currentKeyId) this.initializeKeys();
    return payload.startsWith(`${CIPHERTEXT_PREFIX}:${this.currentKeyId}:`);
  }

  rotateCiphertext(payload: string): string {
    if (this.isEncryptedWithCurrentKey(payload)) {
      return payload;
    }
    const plain = this.decrypt(payload);
    return this.encrypt(plain);
  }
}

