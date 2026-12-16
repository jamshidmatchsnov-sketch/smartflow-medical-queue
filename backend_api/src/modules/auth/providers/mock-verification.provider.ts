import { Injectable, BadRequestException, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan, IsNull } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { createHash, randomInt } from 'crypto';
import { OtpCode } from '../otp-code.entity';
import { DbContextService } from '../../../database/db-context.service';
import {
  PhoneVerificationProvider,
  InitiateVerificationParams,
  InitiateVerificationResult,
  VerifyParams,
  VerifyResult,
} from './phone-verification-provider.interface';

@Injectable()
export class MockVerificationProvider implements PhoneVerificationProvider {
  readonly name = 'mock' as const;
  private readonly logger = new Logger(MockVerificationProvider.name);

  constructor(
    @InjectRepository(OtpCode)
    private readonly otpRepository: Repository<OtpCode>,
    private readonly configService: ConfigService,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private hashCode(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }

  async initiate(params: InitiateVerificationParams): Promise<InitiateVerificationResult> {
    const { phone } = params;
    if (!phone) {
      throw new BadRequestException('Telefon raqami kiritilishi shart');
    }

    const expiresSeconds = this.configService.get<number>('OTP_EXPIRES_SECONDS', 300);
    const code = randomInt(100000, 999999).toString();
    const codeHash = this.hashCode(code);
    const expiresAt = new Date(Date.now() + expiresSeconds * 1000);

    if (this.dbContext) {
      await this.dbContext.query(
        `SELECT auth_otp_create($1, $2, $3)`,
        [phone, codeHash, expiresAt],
      );
    } else {
      // Eski ishlatilmagan kodlarni tozalash
      await this.otpRepository.delete({ phone, usedAt: IsNull() });

      const otp = this.otpRepository.create({
        phone,
        codeHash,
        attempts: 0,
        expiresAt,
      });
      await this.otpRepository.save(otp);
    }

    // Qat'iy shart: faqat DEMO_MODE=true, NODE_ENV=development, SMS_MOCK=true bo'lganda kod qaytadi
    const isDemo = this.configService.get<string>('DEMO_MODE') === 'true';
    const isDev = this.configService.get<string>('NODE_ENV', 'development') === 'development';
    const isSmsMock = this.configService.get<string>('SMS_MOCK', 'true') === 'true';

    let mockCode: string | undefined = undefined;
    if (isDemo && isDev && isSmsMock) {
      mockCode = code;
    }

    this.logger.log(`[SMS MOCK] To: ${phone} | Amal qilish: ${expiresSeconds}s`);

    return {
      provider: 'mock',
      message: 'Tasdiqlash kodi telefon raqamingizga yuborildi',
      mockCode,
      expiresInSeconds: expiresSeconds,
    };
  }

  async verify(params: VerifyParams): Promise<VerifyResult> {
    const { phone, code, consentAccepted } = params;
    if (!phone || !code) {
      throw new BadRequestException('Telefon raqami va tasdiqlash kodi kiritilishi shart');
    }

    const maxAttempts = this.configService.get<number>('OTP_MAX_ATTEMPTS', 5);
    const inputHash = this.hashCode(code);

    if (this.dbContext) {
      const rows = await this.dbContext.query<{ status: string; attempts_left: number }[]>(
        `SELECT * FROM auth_otp_verify_and_consume($1, $2, $3)`,
        [phone, inputHash, maxAttempts],
      );
      const res = rows[0];
      if (!res || res.status === 'NOT_FOUND') {
        throw new BadRequestException('Tasdiqlash kodi topilmadi yoki muddati o\'tgan');
      }
      if (res.status === 'USED') {
        throw new BadRequestException('Ushbu kod allaqachon ishlatilgan');
      }
      if (res.status === 'MAX_ATTEMPTS') {
        throw new BadRequestException('Maksimal urinishlar soni tugadi. Yangi kod so\'rang');
      }
      if (res.status === 'INVALID') {
        throw new BadRequestException(`Noto'g'ri kod. Qolgan urinishlar: ${res.attempts_left}`);
      }
      return {
        verified: true,
        phone,
        consentAcceptedAt: consentAccepted ? new Date() : undefined,
      };
    }

    const otpRecord = await this.otpRepository.findOne({
      where: {
        phone,
        expiresAt: MoreThan(new Date()),
      },
      select: {
        id: true,
        phone: true,
        codeHash: true,
        attempts: true,
        expiresAt: true,
        usedAt: true,
      },
      order: { createdAt: 'DESC' },
    });

    if (!otpRecord) {
      throw new BadRequestException('Tasdiqlash kodi topilmadi yoki muddati o\'tgan');
    }

    if (otpRecord.usedAt) {
      throw new BadRequestException('Ushbu kod allaqachon ishlatilgan');
    }

    if (otpRecord.attempts >= maxAttempts) {
      throw new BadRequestException('Maksimal urinishlar soni tugadi. Yangi kod so\'rang');
    }

    if (otpRecord.codeHash !== inputHash) {
      otpRecord.attempts += 1;
      await this.otpRepository.save(otpRecord);
      const remaining = maxAttempts - otpRecord.attempts;
      throw new BadRequestException(`Noto'g'ri kod. Qolgan urinishlar: ${remaining}`);
    }

    otpRecord.usedAt = new Date();
    await this.otpRepository.save(otpRecord);

    return {
      verified: true,
      phone,
      consentAcceptedAt: consentAccepted ? new Date() : undefined,
    };
  }
}

