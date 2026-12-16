import { describe, it, expect } from 'vitest';
import { redactSensitiveText } from './redacting-logger';

describe('RedactingLogger / redactSensitiveText (Unit)', () => {
  it('redacts Uzbek phone numbers, JWTs, Bearer tokens, cookies, OTP, passwords, and storage paths', () => {
    const sample = [
      'phone:+998901234567',
      'Authorization: Bearer abc.def_123',
      'jwt=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.signature123',
      'Cookie: access_token=supersecretcookie; path=/',
      'otp=482910',
      'password=VerySecretPass123!',
      'documentPath=secret-license.pdf',
      'file=storage/licenses/12345-abc.pdf',
      'GET /api/v1/hospitals/nearby?lat=41.5534&lng=60.6317&radiusKm=50',
    ].join(' | ');

    const redacted = redactSensitiveText(sample);

    expect(redacted).not.toContain('901234567');
    expect(redacted).not.toContain('abc.def_123');
    expect(redacted).not.toContain('eyJhbGciOi');
    expect(redacted).not.toContain('supersecretcookie');
    expect(redacted).not.toContain('482910');
    expect(redacted).not.toContain('VerySecretPass123');
    expect(redacted).not.toContain('secret-license.pdf');
    expect(redacted).not.toContain('12345-abc.pdf');
    expect(redacted).not.toContain('41.5534');
    expect(redacted).not.toContain('60.6317');
    expect(redacted).toContain('+998[REDACTED]');
    expect(redacted).toContain('[REDACTED_JWT]');
    expect(redacted).toContain('documentPath=[REDACTED]');
    expect(redacted).toContain('storage/[REDACTED]');
    expect(redacted).toContain('lat=[REDACTED]&lng=[REDACTED]');
  });
});

