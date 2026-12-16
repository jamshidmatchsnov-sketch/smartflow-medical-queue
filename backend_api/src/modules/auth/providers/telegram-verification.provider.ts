import { Injectable, BadRequestException, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import {
  VerificationToken,
  VerificationStatus,
} from '../verification-token.entity';
import { DbContextService } from '../../../database/db-context.service';
import {
  PhoneVerificationProvider,
  InitiateVerificationParams,
  InitiateVerificationResult,
  VerifyParams,
  VerifyResult,
} from './phone-verification-provider.interface';

@Injectable()
export class TelegramVerificationProvider implements PhoneVerificationProvider {
  readonly name = 'telegram' as const;
  private readonly logger = new Logger(TelegramVerificationProvider.name);

  constructor(
    @InjectRepository(VerificationToken)
    private readonly tokenRepository: Repository<VerificationToken>,
    private readonly configService: ConfigService,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  public hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async initiate(params: InitiateVerificationParams): Promise<InitiateVerificationResult> {
    const { phone, ipAddress, consentAccepted } = params;

    // 5 daqiqalik yaroqlilik (300 soniya)
    const expiresInSeconds = 300;
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);

    // Xavfsiz tasodifiy token
    const rawToken = randomBytes(24).toString('base64url');
    const tokenHash = this.hashToken(rawToken);

    if (this.dbContext) {
      await this.dbContext.query(
        `SELECT auth_vt_create($1, $2, $3, $4, $5)`,
        [
          tokenHash,
          phone || null,
          ipAddress || null,
          consentAccepted ? new Date() : null,
          expiresAt,
        ],
      );
    } else {
      const record = this.tokenRepository.create({
        tokenHash,
        phone: phone || undefined,
        status: VerificationStatus.PENDING,
        ipAddress,
        consentAcceptedAt: consentAccepted ? new Date() : undefined,
        expiresAt,
      });
      await this.tokenRepository.save(record);
    }

    const botUsername = this.configService.get<string>(
      'TELEGRAM_BOT_USERNAME',
      'smartflow_clinic_bot',
    );
    const botUrl = `https://t.me/${botUsername}?start=${rawToken}`;

    // Token qiymatini loglarga YOZMAYMIZ (xavfsizlik talabi)
    this.logger.log(`[Telegram Auth] Yangi sessiya yaratildi (TTL: ${expiresInSeconds}s, IP: ${ipAddress || 'unknown'})`);

    return {
      provider: 'telegram',
      message: 'Telegram orqali telefon raqamingizni tasdiqlang',
      token: rawToken,
      botUrl,
      botUsername,
      expiresInSeconds,
    };
  }

  async verify(params: VerifyParams): Promise<VerifyResult> {
    const { token } = params;
    if (!token) {
      throw new BadRequestException('Tasdiqlash tokeni taqdim etilmadi');
    }

    const tokenHash = this.hashToken(token);
    let tokenRecord: Partial<VerificationToken> | null = null;

    if (this.dbContext) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_vt_get_by_hash($1)`,
        [tokenHash],
      );
      if (rows.length) {
        const r = rows[0];
        tokenRecord = {
          id: r.id,
          phone: r.phone ?? undefined,
          telegramUserId: r.telegram_user_id ?? undefined,
          status: r.status,
          consentAcceptedAt: r.consent_accepted_at ?? undefined,
          expiresAt: new Date(r.expires_at),
          usedAt: r.used_at ? new Date(r.used_at) : undefined,
          createdAt: new Date(r.created_at),
        };
      }
    } else {
      tokenRecord = await this.tokenRepository.findOne({
        where: { tokenHash },
        select: {
          id: true,
          phone: true,
          telegramUserId: true,
          status: true,
          consentAcceptedAt: true,
          expiresAt: true,
          usedAt: true,
          createdAt: true,
        },
      });
    }

    if (!tokenRecord) {
      throw new BadRequestException('Tasdiqlash sessiyasi topilmadi');
    }

    if (tokenRecord.status === VerificationStatus.USED || tokenRecord.usedAt) {
      throw new BadRequestException('Ushbu tasdiqlash havolasi allaqachon ishlatilgan');
    }

    if (
      tokenRecord.status === VerificationStatus.EXPIRED ||
      (tokenRecord.expiresAt && tokenRecord.expiresAt < new Date())
    ) {
      if (tokenRecord.status !== VerificationStatus.EXPIRED) {
        if (this.dbContext) {
          await this.dbContext.query(
            `SELECT auth_vt_mark_status($1, $2, $3)`,
            [tokenRecord.id, VerificationStatus.EXPIRED, null],
          );
        } else {
          tokenRecord.status = VerificationStatus.EXPIRED;
          await this.tokenRepository.save(tokenRecord as VerificationToken);
        }
      }
      throw new BadRequestException('Tasdiqlash sessiyasi muddati o\'tgan. Qayta urinib ko\'ring');
    }

    if (tokenRecord.status === VerificationStatus.PENDING) {
      return {
        verified: false,
        phone: '',
        message: 'Telegram orqali tasdiqlanish kutilmoqda',
      };
    }

    if (tokenRecord.status === VerificationStatus.VERIFIED) {
      if (!tokenRecord.phone) {
        throw new BadRequestException('Telefon raqami topilmadi');
      }

      // Tokenni bir martalik qilib belgilash (USED)
      const now = new Date();
      if (this.dbContext) {
        await this.dbContext.query(
          `SELECT auth_vt_mark_status($1, $2, $3)`,
          [tokenRecord.id, VerificationStatus.USED, now],
        );
      } else {
        tokenRecord.status = VerificationStatus.USED;
        tokenRecord.usedAt = now;
        await this.tokenRepository.save(tokenRecord as VerificationToken);
      }

      return {
        verified: true,
        phone: tokenRecord.phone,
        telegramUserId: tokenRecord.telegramUserId,
        consentAcceptedAt: tokenRecord.consentAcceptedAt,
        message: 'Muvaffaqiyatli tasdiqlandi',
      };
    }

    throw new BadRequestException('Noma\'lum sessiya holati');
  }
}

