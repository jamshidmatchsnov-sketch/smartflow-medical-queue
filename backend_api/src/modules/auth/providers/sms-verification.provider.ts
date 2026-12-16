import { Injectable, BadRequestException } from '@nestjs/common';
import {
  PhoneVerificationProvider,
  InitiateVerificationParams,
  InitiateVerificationResult,
  VerifyParams,
  VerifyResult,
} from './phone-verification-provider.interface';

@Injectable()
export class SmsVerificationProvider implements PhoneVerificationProvider {
  readonly name = 'sms' as const;

  async initiate(_params: InitiateVerificationParams): Promise<InitiateVerificationResult> {
    throw new BadRequestException(
      'Hozirda SMS provayderi ulanmagan. Iltimos, Telegram orqali tasdiqlash usulidan foydalaning.',
    );
  }

  async verify(_params: VerifyParams): Promise<VerifyResult> {
    throw new BadRequestException(
      'Hozirda SMS provayderi ulanmagan. Iltimos, Telegram orqali tasdiqlash usulidan foydalaning.',
    );
  }
}

