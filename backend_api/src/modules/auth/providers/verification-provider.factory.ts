import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PhoneVerificationProvider,
  VerificationProviderType,
} from './phone-verification-provider.interface';
import { MockVerificationProvider } from './mock-verification.provider';
import { TelegramVerificationProvider } from './telegram-verification.provider';
import { SmsVerificationProvider } from './sms-verification.provider';

@Injectable()
export class VerificationProviderFactory {
  private readonly logger = new Logger(VerificationProviderFactory.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly mockProvider: MockVerificationProvider,
    private readonly telegramProvider: TelegramVerificationProvider,
    private readonly smsProvider: SmsVerificationProvider,
  ) {}

  getActiveProviderType(): VerificationProviderType {
    const raw = this.configService.get<string>('VERIFICATION_PROVIDER', 'telegram').toLowerCase();
    if (raw === 'mock') {
      const demo = this.configService.get<string>('DEMO_MODE') === 'true';
      const nodeEnv = this.configService.get<string>('NODE_ENV', process.env.NODE_ENV || 'development');
      if (demo && nodeEnv === 'development') {
        return 'mock';
      }
      this.logger.warn('Mock tasdiqlash faqat DEMO_MODE=true va NODE_ENV=development holatida ruxsat etiladi; telegram ishlatiladi.');
      return 'telegram';
    }
    if (raw === 'telegram' || raw === 'sms') {
      return raw as VerificationProviderType;
    }
    return 'telegram';
  }

  getProvider(overrideType?: VerificationProviderType): PhoneVerificationProvider {
    const targetType = overrideType || this.getActiveProviderType();
    switch (targetType) {
      case 'mock':
        return this.mockProvider;
      case 'telegram':
        return this.telegramProvider;
      case 'sms':
        return this.smsProvider;
      default:
        return this.telegramProvider;
    }
  }
}

