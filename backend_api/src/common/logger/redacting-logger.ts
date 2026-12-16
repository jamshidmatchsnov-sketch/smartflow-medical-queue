import { ConsoleLogger, LogLevel } from '@nestjs/common';

export function redactSensitiveText(input: unknown): string {
  const str = typeof input === 'string' ? input : JSON.stringify(input ?? '');
  if (!str) return '';

  return str
    // JWT tokenlar (eyJ...)
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_JWT]')
    // Bearer / cookie tokenlar
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/(access_token=)[^;\s]+/gi, '$1[REDACTED]')
    // Telefon raqamlar (+998...)
    .replace(/\+998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/g, '+998[REDACTED]')
    // Parol, OTP, sir va hujjat kalit-qiymat juftliklari
    .replace(
      /\b(password|passwordHash|secret|otp|code|token|encryptionKey|documentPath|documentName|originalName)\b(["']?\s*[:=]\s*["']?)([^"',\s};\]]+)/gi,
      '$1$2[REDACTED]',
    )
    // Joylashuv koordinatalari (lat/lng query parametrlari va JSON maydonlari hech qachon logga tushmasin)
    .replace(/\b(lat|lng|latitude|longitude)\b(["']?\s*[:=]\s*["']?)-?\d+(?:\.\d+)?/gi, '$1$2[REDACTED]')
    // Storage fayl yo'llari
    .replace(/storage[\\/][^\s"',}]+/gi, 'storage/[REDACTED]');
}

export class RedactingLogger extends ConsoleLogger {
  constructor(context?: string, options: { logLevels?: LogLevel[] } = {}) {
    super(context ?? 'SmartFlow', options);
  }

  log(message: any, ...optionalParams: any[]) {
    super.log(redactSensitiveText(message), ...optionalParams.map(redactSensitiveText));
  }

  error(message: any, ...optionalParams: any[]) {
    super.error(redactSensitiveText(message), ...optionalParams.map(redactSensitiveText));
  }

  warn(message: any, ...optionalParams: any[]) {
    super.warn(redactSensitiveText(message), ...optionalParams.map(redactSensitiveText));
  }

  debug(message: any, ...optionalParams: any[]) {
    super.debug(redactSensitiveText(message), ...optionalParams.map(redactSensitiveText));
  }

  verbose(message: any, ...optionalParams: any[]) {
    super.verbose(redactSensitiveText(message), ...optionalParams.map(redactSensitiveText));
  }
}

