import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan, IsNull } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomInt, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { OtpCode } from './otp-code.entity';
import { VerificationStatus, VerificationToken } from './verification-token.entity';
import { UsersService } from '../users/users.service';
import { User } from '../users/user.entity';
import { UserRole, UserStatus } from '../../common/enums';
import { OtpRequestDto } from './dto/otp-request.dto';
import { OtpVerifyDto } from './dto/otp-verify.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { InitiateVerificationDto } from './dto/initiate-verification.dto';
import { VerifyVerificationDto } from './dto/verify-verification.dto';
import { RegisterStartDto } from './dto/register-start.dto';
import { LoginStartDto } from './dto/login-start.dto';
import { VerifyCodeDto } from './dto/verify-code.dto';
import { ResendCodeDto } from './dto/resend-code.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { PatientLoginDto } from './dto/patient-login.dto';
import { PatientSetupPasswordDto } from './dto/patient-setup-password.dto';
import { PasswordResetStartDto } from './dto/password-reset-start.dto';
import { VerificationProviderFactory } from './providers/verification-provider.factory';
import { TelegramBotService } from './telegram-bot.service';
import { DbContextService } from '../../database/db-context.service';
import { normalizeUzPhone } from '../../common/utils/phone.util';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(OtpCode)
    private readonly otpRepository: Repository<OtpCode>,
    @InjectRepository(VerificationToken)
    private readonly verificationTokenRepository: Repository<VerificationToken>,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly providerFactory: VerificationProviderFactory,
    @Optional()
    private readonly dbContext?: DbContextService,
    @Optional()
    private readonly telegramBotService?: TelegramBotService,
  ) {}

  private isDemoMockAllowed(): boolean {
    const demo = this.configService.get<string>('DEMO_MODE') === 'true';
    const nodeEnv = this.configService.get<string>('NODE_ENV', process.env.NODE_ENV || 'development');
    return demo && nodeEnv === 'development';
  }

  private getBotUsername(): string {
    return (
      this.configService.get<string>('TELEGRAM_BOT_USERNAME', 'smartflow_clinic_bot') ||
      'smartflow_clinic_bot'
    ).replace(/^@/, '');
  }

  /**
   * Autentifikatsiya konfiguratsiyasini olish
   */
  getConfig() {
    const provider = this.providerFactory.getActiveProviderType();
    const botUsername = this.getBotUsername();
    const demoMode = this.isDemoMockAllowed();

    return {
      provider,
      botUsername,
      demoMode,
    };
  }

  private async checkAuthRateLimits(ipAddress?: string, phone?: string): Promise<void> {
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);

    if (this.dbContext) {
      const vtRows = await this.dbContext.query<{ ip_count: number; phone_count: number }[]>(
        `SELECT * FROM auth_vt_count_recent($1, $2, $3)`,
        [ipAddress || null, phone || null, oneMinuteAgo],
      );
      const recentIpAttempts = Number(vtRows[0]?.ip_count || 0);
      if (ipAddress && recentIpAttempts >= 5) {
        throw new BadRequestException(
          'Juda ko\'p urinish amalga oshirildi (IP limit). Iltimos, 1 daqiqa kuting.',
        );
      }
      if (phone) {
        const otpRows = await this.dbContext.query<{ auth_otp_count_recent: number }[]>(
          `SELECT auth_otp_count_recent($1, $2)`,
          [phone, oneMinuteAgo],
        );
        const recentPhoneTokens = Number(vtRows[0]?.phone_count || 0);
        const recentPhoneOtps = Number(otpRows[0]?.auth_otp_count_recent || 0);
        if (recentPhoneTokens + recentPhoneOtps >= 5) {
          throw new BadRequestException(
            'Ushbu raqam uchun juda ko\'p so\'rov yuborildi. Iltimos, 1 daqiqa kuting.',
          );
        }
      }
      return;
    }

    if (ipAddress) {
      const recentIpAttempts = await this.verificationTokenRepository.count({
        where: { ipAddress, createdAt: MoreThan(oneMinuteAgo) },
      });
      if (recentIpAttempts >= 5) {
        throw new BadRequestException(
          'Juda ko\'p urinish amalga oshirildi (IP limit). Iltimos, 1 daqiqa kuting.',
        );
      }
    }
    if (phone) {
      const recentPhoneTokens = await this.verificationTokenRepository.count({
        where: { phone, createdAt: MoreThan(oneMinuteAgo) },
      });
      const recentPhoneOtps = await this.otpRepository.count({
        where: { phone, createdAt: MoreThan(oneMinuteAgo) },
      });
      if (recentPhoneTokens + recentPhoneOtps >= 5) {
        throw new BadRequestException(
          'Ushbu raqam uchun juda ko\'p so\'rov yuborildi. Iltimos, 1 daqiqa kuting.',
        );
      }
    }
  }

  /**
   * A-FAZA: Yangi foydalanuvchi ro'yxatdan o'tishini boshlash (Telegram bot tasdiqlash)
   */
  async startRegistration(dto: RegisterStartDto, ipAddress?: string) {
    if (dto.consentAccepted !== true) {
      throw new BadRequestException(
        'Shaxsiy ma\'lumotlarni qayta ishlashga rozilik bildirish majburiy',
      );
    }

    const phone = normalizeUzPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException(
        'Telefon raqami +998XXXXXXXXX formatida bo\'lishi kerak',
      );
    }

    await this.checkAuthRateLimits(ipAddress, phone);

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = this.hashCode(rawToken);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const consentAt = new Date();
    const firstName = dto.firstName.trim();
    const lastName = dto.lastName.trim();

    if (this.dbContext) {
      await this.dbContext.query(
        `SELECT auth_vt_create_session($1, $2, $3, $4, $5, $6, $7, $8)`,
        [tokenHash, phone, firstName, lastName, 'REGISTER', ipAddress || null, consentAt, expiresAt],
      );
    } else {
      await this.verificationTokenRepository.save(
        this.verificationTokenRepository.create({
          tokenHash,
          phone,
          firstName,
          lastName,
          purpose: 'REGISTER',
          status: VerificationStatus.PENDING,
          ipAddress,
          consentAcceptedAt: consentAt,
          expiresAt,
        }),
      );
    }

    const botUsername = this.getBotUsername();
    const botUrl = `https://t.me/${botUsername}?start=${rawToken}`;

    // Agar ushbu raqam egasi avval Telegram botga bog'langan bo'lsa, kodni to'g'ridan-to'g'ri ham yuboramiz
    let existingChatId: string | null = null;
    if (this.dbContext) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_find_user_profile_by_phone($1)`,
        [phone],
      );
      if (rows.length && rows[0].status === UserStatus.ACTIVE && rows[0].telegram_chat_id) {
        existingChatId = String(rows[0].telegram_chat_id);
      }
    } else {
      const existingUser = await this.usersService.findByPhone(phone);
      if (existingUser && existingUser.status === UserStatus.ACTIVE && existingUser.telegramChatId) {
        existingChatId = existingUser.telegramChatId;
      }
    }
    if (existingChatId) {
      const cooldownRemaining = await this.getResendCooldownRemaining(phone);
      if (cooldownRemaining === 0) {
        await this.issueAndSendTelegramCode(phone, existingChatId);
      }
    }

    return {
      sessionToken: rawToken,
      botUrl,
      botUsername,
      expiresInSeconds: 300,
      resendCooldownSeconds: 60,
      message: 'Tasdiqlash so\'rovi yaratildi. Telegram botda raqamingizni tasdiqlang.',
    };
  }

  /**
   * A-FAZA: Mavjud foydalanuvchi kirishi (telegram_chat_id bor bo'lsa kodni to'g'ridan-to'g'ri yuboradi;
   * yo'q bo'lsa Telegram bog'lash havolasini qaytaradi; enumeratsiyaga qarshi bir xil javob formati)
   */
  async startLogin(dto: LoginStartDto, ipAddress?: string) {
    const phone = normalizeUzPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException(
        'Telefon raqami +998XXXXXXXXX formatida bo\'lishi kerak',
      );
    }

    await this.checkAuthRateLimits(ipAddress, phone);

    // Har doim bog'lash uchun zaxira sessiya token yaratamiz (enumeratsiya oldini olish uchun)
    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = this.hashCode(rawToken);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    if (this.dbContext) {
      await this.dbContext.query(
        `SELECT auth_vt_create_session($1, $2, $3, $4, $5, $6, $7, $8)`,
        [tokenHash, phone, null, null, 'LOGIN', ipAddress || null, null, expiresAt],
      );
    } else {
      await this.verificationTokenRepository.save(
        this.verificationTokenRepository.create({
          tokenHash,
          phone,
          purpose: 'LOGIN',
          status: VerificationStatus.PENDING,
          ipAddress,
          expiresAt,
        }),
      );
    }

    // Foydalanuvchi mavjud va telegram_chat_id bor bo'lsa, 6 xonali kodni to'g'ridan-to'g'ri Telegram'ga yuboramiz
    let chatId: string | null = null;
    if (this.dbContext) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_find_user_profile_by_phone($1)`,
        [phone],
      );
      if (rows.length && rows[0].status === UserStatus.ACTIVE && rows[0].telegram_chat_id) {
        chatId = String(rows[0].telegram_chat_id);
      }
    } else {
      const user = await this.usersService.findByPhone(phone);
      if (user && user.status === UserStatus.ACTIVE && user.telegramChatId) {
        chatId = user.telegramChatId;
      }
    }

    if (chatId) {
      const cooldownRemaining = await this.getResendCooldownRemaining(phone);
      if (cooldownRemaining === 0) {
        await this.issueAndSendTelegramCode(phone, chatId);
      }
    }

    const botUsername = this.getBotUsername();
    const botUrl = `https://t.me/${botUsername}?start=${rawToken}`;

    return {
      sessionToken: rawToken,
      botUrl,
      botUsername,
      expiresInSeconds: 300,
      resendCooldownSeconds: 60,
      message:
        'Tasdiqlash so\'rovi qabul qilindi. Telegram hisobingiz bog\'langan bo\'lsa kod yuborildi, aks holda bot orqali raqamingizni tasdiqlang.',
    };
  }

  /**
   * Bemor parolini esdan chiqarganda Telegram bot orqali qayta tasdiqlashni boshlash
   */
  async startPasswordReset(dto: PasswordResetStartDto, ipAddress?: string) {
    const phone = normalizeUzPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException(
        'Telefon raqami +998XXXXXXXXX formatida bo\'lishi kerak',
      );
    }

    await this.checkAuthRateLimits(ipAddress, phone);

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = this.hashCode(rawToken);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    if (this.dbContext) {
      await this.dbContext.query(
        `SELECT auth_vt_create_session($1, $2, $3, $4, $5, $6, $7, $8)`,
        [tokenHash, phone, null, null, 'RESET_PASSWORD', ipAddress || null, null, expiresAt],
      );
    } else {
      await this.verificationTokenRepository.save(
        this.verificationTokenRepository.create({
          tokenHash,
          phone,
          purpose: 'RESET_PASSWORD',
          status: VerificationStatus.PENDING,
          ipAddress,
          expiresAt,
        }),
      );
    }

    let chatId: string | null = null;
    if (this.dbContext) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_find_user_profile_by_phone($1)`,
        [phone],
      );
      if (rows.length && rows[0].status === UserStatus.ACTIVE && rows[0].telegram_chat_id) {
        chatId = String(rows[0].telegram_chat_id);
      }
    } else {
      const user = await this.usersService.findByPhone(phone);
      if (user && user.status === UserStatus.ACTIVE && user.telegramChatId) {
        chatId = user.telegramChatId;
      }
    }

    if (chatId) {
      const cooldownRemaining = await this.getResendCooldownRemaining(phone);
      if (cooldownRemaining === 0) {
        await this.issueAndSendTelegramCode(phone, chatId);
      }
    }

    const botUsername = this.getBotUsername();
    const botUrl = `https://t.me/${botUsername}?start=${rawToken}`;

    return {
      sessionToken: rawToken,
      botUrl,
      botUsername,
      expiresInSeconds: 300,
      resendCooldownSeconds: 60,
      message:
        'Parolni tiklash so\'rovi qabul qilindi. Telegram hisobingiz bog\'langan bo\'lsa 6 xonali kod yuborildi, aks holda bot orqali raqamingizni tasdiqlang.',
    };
  }

  /**
   * A-FAZA: Sessiya holatini polling orqali tekshirish (PII qaytarmaydi)
   */
  async getSessionStatus(rawToken: string) {
    if (!rawToken || rawToken.length < 16) {
      throw new BadRequestException('Noto\'g\'ri sessiya tokeni');
    }

    const tokenHash = this.hashCode(rawToken);
    let rec: any = null;
    if (this.dbContext) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_vt_get_session($1)`,
        [tokenHash],
      );
      rec = rows[0] || null;
    } else {
      rec = await this.verificationTokenRepository.findOne({ where: { tokenHash } });
    }

    if (!rec) {
      return { status: 'NOT_FOUND', codeSent: false };
    }

    const expiresAt = new Date(rec.expires_at ?? rec.expiresAt);
    const status =
      rec.status === VerificationStatus.PENDING && expiresAt < new Date()
        ? VerificationStatus.EXPIRED
        : rec.status;
    const codeSent = Boolean(rec.code_sent_at ?? rec.codeSentAt) || status === VerificationStatus.VERIFIED;

    return {
      status,
      codeSent,
      expiresAt: expiresAt.toISOString(),
    };
  }

  /**
   * A-FAZA: 6 xonali kodni qayta yuborish (60 soniya sovutish cheklovi bilan)
   */
  async resendCode(dto: ResendCodeDto, ipAddress?: string) {
    const phone = normalizeUzPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException(
        'Telefon raqami +998XXXXXXXXX formatida bo\'lishi kerak',
      );
    }

    await this.checkAuthRateLimits(ipAddress, phone);

    const remaining = await this.getResendCooldownRemaining(phone);
    if (remaining > 0) {
      throw new BadRequestException(
        `Kodni qayta yuborish uchun ${remaining} soniya kuting`,
      );
    }

    let chatId: string | null = null;

    if (dto.sessionToken) {
      const tokenHash = this.hashCode(dto.sessionToken);
      const rows = this.dbContext
        ? await this.dbContext.query<any[]>(`SELECT * FROM auth_vt_get_session($1)`, [tokenHash])
        : [];
      const rec = rows[0];
      if (
        rec &&
        rec.phone === phone &&
        rec.telegram_chat_id &&
        rec.status === VerificationStatus.VERIFIED &&
        new Date(rec.expires_at) > new Date()
      ) {
        chatId = String(rec.telegram_chat_id);
      }
    }

    if (!chatId && this.dbContext) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_find_user_profile_by_phone($1)`,
        [phone],
      );
      if (rows.length && rows[0].status === UserStatus.ACTIVE && rows[0].telegram_chat_id) {
        chatId = String(rows[0].telegram_chat_id);
      }
    }

    if (chatId) {
      await this.issueAndSendTelegramCode(phone, chatId);
    }

    return {
      message: 'Agar Telegram hisobingiz bog\'langan bo\'lsa, yangi 6 xonali kod yuborildi.',
      resendCooldownSeconds: 60,
    };
  }

  /**
   * A-FAZA: 6 xonali kodni tekshirish va tizimga kiritish (PATIENT hisobini yaratish/yangilash)
   */
  async verifyCodeAndAuthenticate(dto: VerifyCodeDto): Promise<{ user: User; accessToken: string }> {
    const phone = normalizeUzPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException(
        'Telefon raqami +998XXXXXXXXX formatida bo\'lishi kerak',
      );
    }

    let sessionRec: any = null;
    if (dto.sessionToken) {
      const tokenHash = this.hashCode(dto.sessionToken);
      if (this.dbContext) {
        const rows = await this.dbContext.query<any[]>(
          `SELECT * FROM auth_vt_get_session($1)`,
          [tokenHash],
        );
        sessionRec = rows[0] || null;
      } else {
        sessionRec = await this.verificationTokenRepository.findOne({ where: { tokenHash } });
      }

      if (!sessionRec) {
        throw new BadRequestException('Tasdiqlash sessiyasi topilmadi');
      }
      if (sessionRec.status === VerificationStatus.USED) {
        throw new BadRequestException('Tasdiqlash sessiyasi allaqachon ishlatilgan');
      }
      const expiresAt = new Date(sessionRec.expires_at ?? sessionRec.expiresAt);
      if (sessionRec.status === VerificationStatus.EXPIRED || expiresAt < new Date()) {
        throw new BadRequestException('Tasdiqlash sessiyasining muddati tugagan');
      }
      if (sessionRec.phone && sessionRec.phone !== phone) {
        throw new BadRequestException('Telefon raqami sessiyaga mos kelmadi');
      }
    }

    // 6 xonali xeshlangan kodni tekshirish (5 daqiqa TTL, max 5 urinish)
    const maxAttempts = Number(this.configService.get<number>('OTP_MAX_ATTEMPTS', 5));
    const codeHash = this.hashCode(dto.code.trim());

    if (this.dbContext) {
      // Noto'g'ri urinishlar hisoblagichi (attempts + 1) BadRequestException rollback qilganda ham
      // bazada saqlanib qolishi uchun alohida tranzaksiyada bajariladi!
      const rows = await this.dbContext.runWithContext(
        { role: 'PUBLIC' },
        (em) =>
          em.query<{ status: string; attempts_left: number }[]>(
            `SELECT * FROM auth_otp_verify_and_consume($1, $2, $3)`,
            [phone, codeHash, maxAttempts],
          ),
      );
      const outcome = rows[0];
      if (!outcome || outcome.status === 'NOT_FOUND') {
        throw new BadRequestException('Tasdiqlash kodi topilmadi yoki muddati tugagan');
      }
      if (outcome.status === 'USED') {
        throw new BadRequestException('Bu kod allaqachon ishlatilgan');
      }
      if (outcome.status === 'MAX_ATTEMPTS') {
        throw new BadRequestException('Noto\'g\'ri urinishlar soni tugadi (5/5). Yangi kod so\'rang.');
      }
      if (outcome.status === 'INVALID') {
        throw new BadRequestException(
          `Kod noto'g'ri. Qolgan urinishlar: ${outcome.attempts_left}`,
        );
      }
    } else {
      const otp = await this.otpRepository.findOne({
        where: { phone, expiresAt: MoreThan(new Date()) },
        order: { createdAt: 'DESC' },
        select: {
          id: true,
          phone: true,
          codeHash: true,
          attempts: true,
          expiresAt: true,
          usedAt: true,
        },
      });
      if (!otp) {
        throw new BadRequestException('Tasdiqlash kodi topilmadi yoki muddati tugagan');
      }
      if (otp.usedAt) {
        throw new BadRequestException('Bu kod allaqachon ishlatilgan');
      }
      if (otp.attempts >= maxAttempts) {
        throw new BadRequestException('Noto\'g\'ri urinishlar soni tugadi (5/5). Yangi kod so\'rang.');
      }
      if (otp.codeHash !== codeHash) {
        otp.attempts += 1;
        await this.otpRepository.save(otp);
        throw new BadRequestException(
          `Kod noto'g'ri. Qolgan urinishlar: ${Math.max(0, maxAttempts - otp.attempts)}`,
        );
      }
      otp.usedAt = new Date();
      await this.otpRepository.save(otp);
    }

    // Bir martalik tokenni USED deb belgilash
    if (sessionRec) {
      if (this.dbContext) {
        await this.dbContext.query(`SELECT auth_vt_mark_status($1, $2, $3)`, [
          sessionRec.id,
          VerificationStatus.USED,
          new Date(),
        ]);
      } else {
        sessionRec.status = VerificationStatus.USED;
        sessionRec.usedAt = new Date();
        await this.verificationTokenRepository.save(sessionRec);
      }
    }

    const firstName = (sessionRec?.first_name ?? sessionRec?.firstName ?? '').trim() || null;
    const lastName = (sessionRec?.last_name ?? sessionRec?.lastName ?? '').trim() || null;
    const fullName =
      firstName && lastName
        ? `${firstName} ${lastName}`
        : firstName || `Bemor ${phone.slice(-4)}`;
    const tgUserId = sessionRec?.telegram_user_id ?? sessionRec?.telegramUserId ?? null;
    const tgChatId = sessionRec?.telegram_chat_id ?? sessionRec?.telegramChatId ?? null;
    const consentAt = sessionRec?.consent_accepted_at ?? sessionRec?.consentAcceptedAt ?? null;
    const forcePasswordSetup = sessionRec?.purpose === 'RESET_PASSWORD';

    let user: User;
    if (this.dbContext) {
      const userRows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_upsert_verified_patient($1, $2, $3, $4, $5, $6, $7, $8)`,
        [phone, firstName, lastName, fullName, tgUserId, tgChatId, consentAt, forcePasswordSetup],
      );
      const r = userRows[0];
      user = {
        id: r.id,
        phone: r.phone,
        fullName: r.full_name,
        firstName: r.first_name ?? undefined,
        lastName: r.last_name ?? undefined,
        role: r.role,
        status: r.status,
        hospitalId: r.hospital_id ?? undefined,
        telegramId: r.telegram_id ?? undefined,
        telegramUserId: r.telegram_user_id ?? undefined,
        telegramChatId: r.telegram_chat_id ?? undefined,
        consentAcceptedAt: r.consent_accepted_at ? new Date(r.consent_accepted_at) : undefined,
        consentAt: r.consent_at ? new Date(r.consent_at) : undefined,
        phoneVerifiedAt: r.phone_verified_at ? new Date(r.phone_verified_at) : undefined,
        mustChangePassword: Boolean(r.must_change_password),
        createdAt: new Date(r.created_at),
        updatedAt: new Date(r.updated_at),
      };
    } else {
      let existing = await this.usersService.findByPhone(phone);
      if (!existing) {
        existing = await this.usersService.create({
          phone,
          fullName,
          role: UserRole.PATIENT,
          consentAcceptedAt: consentAt ? new Date(consentAt) : undefined,
        });
        existing.mustChangePassword = true;
      } else if (forcePasswordSetup) {
        existing = await this.usersService.update(existing.id, {
          mustChangePassword: true,
        });
      }
      user = existing;
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Foydalanuvchi hisobi bloklangan');
    }

    const accessToken = this.generateToken(user);
    return { user, accessToken };
  }

  private async getResendCooldownRemaining(phone: string): Promise<number> {
    let lastCreated: Date | null = null;
    if (this.dbContext) {
      const rows = await this.dbContext.query<{ auth_otp_last_created: string | null }[]>(
        `SELECT auth_otp_last_created($1)`,
        [phone],
      );
      if (rows[0]?.auth_otp_last_created) {
        lastCreated = new Date(rows[0].auth_otp_last_created);
      }
    } else {
      const latest = await this.otpRepository.findOne({
        where: { phone },
        order: { createdAt: 'DESC' },
      });
      if (latest) lastCreated = latest.createdAt;
    }

    if (!lastCreated) return 0;
    const elapsedSec = Math.floor((Date.now() - lastCreated.getTime()) / 1000);
    return elapsedSec < 60 ? 60 - elapsedSec : 0;
  }

  private async issueAndSendTelegramCode(phone: string, chatId: string): Promise<void> {
    const code = randomInt(100000, 1000000).toString();
    const codeHash = this.hashCode(code);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    if (this.dbContext) {
      await this.dbContext.query(`SELECT auth_otp_create($1, $2, $3)`, [
        phone,
        codeHash,
        expiresAt,
      ]);
    } else {
      await this.otpRepository.delete({ phone, usedAt: IsNull() });
      await this.otpRepository.save(
        this.otpRepository.create({
          phone,
          codeHash,
          attempts: 0,
          expiresAt,
        }),
      );
    }

    if (this.telegramBotService) {
      await this.telegramBotService.sendCodeToChat(chatId, code);
    }
  }

  /**
   * Yangi autentifikatsiya sessiyasini boshlash (Telegram / Mock / SMS)
   */
  async initiateVerification(dto: InitiateVerificationDto, ipAddress?: string) {
    if (dto.consentAccepted !== true) {
      throw new BadRequestException(
        'Shaxsiy ma\'lumotlarni qayta ishlashga rozilik bildirish majburiy',
      );
    }

    const provider = this.providerFactory.getProvider();
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);

    if (this.dbContext) {
      const vtRows = await this.dbContext.query<{ ip_count: number; phone_count: number }[]>(
        `SELECT * FROM auth_vt_count_recent($1, $2, $3)`,
        [ipAddress || null, dto.phone || null, oneMinuteAgo],
      );
      const recentIpAttempts = Number(vtRows[0]?.ip_count || 0);
      if (ipAddress && recentIpAttempts >= 5) {
        throw new BadRequestException(
          'Juda ko\'p urinish amalga oshirildi (IP limit). Iltimos, 1 daqiqa kuting.',
        );
      }
      if (dto.phone) {
        const otpRows = await this.dbContext.query<{ auth_otp_count_recent: number }[]>(
          `SELECT auth_otp_count_recent($1, $2)`,
          [dto.phone, oneMinuteAgo],
        );
        const recentPhoneTokens = Number(vtRows[0]?.phone_count || 0);
        const recentPhoneOtps = Number(otpRows[0]?.auth_otp_count_recent || 0);
        if (recentPhoneTokens + recentPhoneOtps >= 3) {
          throw new BadRequestException(
            'Ushbu raqam uchun juda ko\'p so\'rov yuborildi. Iltimos, 1 daqiqa kuting.',
          );
        }
      }
    } else {
      // Rate limiting 1: IP bo'yicha (1 daqiqada max 5 ta urinish)
      if (ipAddress) {
        const recentIpAttempts = await this.verificationTokenRepository.count({
          where: {
            ipAddress,
            createdAt: MoreThan(oneMinuteAgo),
          },
        });

        if (recentIpAttempts >= 5) {
          throw new BadRequestException(
            'Juda ko\'p urinish amalga oshirildi (IP limit). Iltimos, 1 daqiqa kuting.',
          );
        }
      }

      // Rate limiting 2: Telefon raqam bo'yicha (1 daqiqada max 3 ta urinish)
      if (dto.phone) {
        const recentPhoneTokens = await this.verificationTokenRepository.count({
          where: {
            phone: dto.phone,
            createdAt: MoreThan(oneMinuteAgo),
          },
        });
        const recentPhoneOtps = await this.otpRepository.count({
          where: {
            phone: dto.phone,
            createdAt: MoreThan(oneMinuteAgo),
          },
        });

        if (recentPhoneTokens + recentPhoneOtps >= 3) {
          throw new BadRequestException(
            'Ushbu raqam uchun juda ko\'p so\'rov yuborildi. Iltimos, 1 daqiqa kuting.',
          );
        }
      }
    }

    return provider.initiate({
      phone: dto.phone,
      ipAddress,
      consentAccepted: dto.consentAccepted,
    });
  }

  /**
   * Sessiyani tekshirish va sessiya yakunida tizimga kirish (JWT berish)
   */
  async verifyVerification(
    dto: VerifyVerificationDto,
  ): Promise<{ verified: boolean; message?: string; user?: User; accessToken?: string }> {
    const provider = this.providerFactory.getProvider();
    const result = await provider.verify(dto);

    if (!result.verified) {
      return {
        verified: false,
        message: result.message || 'Tasdiqlanish kutilmoqda',
      };
    }

    // Telefon raqami orqali foydalanuvchini topish yoki yangi yaratish
    let user = this.usersService.findByPhonePublic
      ? await this.usersService.findByPhonePublic(result.phone)
      : await this.usersService.findByPhone(result.phone);
    if (!user) {
      if (dto.portal === 'staff') {
        throw new UnauthorizedException(
          'Ushbu telefon raqam klinika xodimi (shifokor/admin) sifatida ro\'yxatdan o\'tmagan',
        );
      }
      user = await this.usersService.create({
        phone: result.phone,
        fullName: dto.fullName || `Bemor ${result.phone.slice(-4)}`,
        role: UserRole.PATIENT,
        consentAcceptedAt: result.consentAcceptedAt,
      });
    } else if (
      dto.portal === 'staff' &&
      ![
        UserRole.DOCTOR,
        UserRole.REGISTRAR,
        UserRole.DIRECTOR,
        UserRole.HOSPITAL_ADMIN,
        UserRole.SUPER_ADMIN,
      ].includes(user.role)
    ) {
      throw new UnauthorizedException(
        'Ushbu portal faqat shifokorlar va klinika xodimlari uchun',
      );
    }

    // Telegram ID va rozilik vaqtini yangilash
    let updated = false;
    if (result.telegramUserId && user.telegramId !== result.telegramUserId) {
      user.telegramId = result.telegramUserId;
      updated = true;
    }
    if (result.consentAcceptedAt && !user.consentAcceptedAt) {
      user.consentAcceptedAt = result.consentAcceptedAt;
      updated = true;
    }
    if (updated) {
      if (this.usersService.updateVerificationPublic) {
        await this.usersService.updateVerificationPublic(
          user.id,
          user.telegramId,
          user.consentAcceptedAt,
        );
      } else {
        await this.usersService.update(user.id, {
          telegramId: user.telegramId,
          consentAcceptedAt: user.consentAcceptedAt,
        } as any);
      }
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Foydalanuvchi hisobi faol emas');
    }

    const accessToken = this.generateToken(user);
    return {
      verified: true,
      message: 'Muvaffaqiyatli kirdingiz',
      user,
      accessToken,
    };
  }

  /**
   * Telefon raqamiga 6 xonali SMS kod generatsiya qilish (MOCK)
   */
  async requestOtp(dto: OtpRequestDto): Promise<{ message: string; phone: string; mockCode?: string }> {
    const { phone } = dto;
    const expiresSeconds = this.configService.get<number>('OTP_EXPIRES_SECONDS', 300);

    // 6 xonali tasodifiy kod
    const code = randomInt(100000, 999999).toString();
    const codeHash = this.hashCode(code);
    const expiresAt = new Date(Date.now() + expiresSeconds * 1000);

    if (this.dbContext) {
      await this.dbContext.query(
        `SELECT auth_otp_create($1, $2, $3)`,
        [phone, codeHash, expiresAt],
      );
    } else {
      await this.otpRepository.delete({ phone, usedAt: IsNull() });

      const otp = this.otpRepository.create({
        phone,
        codeHash,
        attempts: 0,
        expiresAt,
      });
      await this.otpRepository.save(otp);
    }

    // Logga telefon raqami va OTP kodi ochiq yozilmaydi (xavfsizlik talabi)
    this.logger.log(`[SMS MOCK] OTP sessiyasi yaratildi (TTL: ${expiresSeconds}s)`);

    const isDemo =
      this.configService.get<string>('DEMO_MODE') === 'true' &&
      this.configService.get<string>('NODE_ENV', 'development') === 'development' &&
      this.configService.get<string>('SMS_MOCK', 'true') === 'true';

    return {
      message: 'Tasdiqlash kodi telefon raqamingizga yuborildi',
      phone,
      mockCode: isDemo ? code : undefined,
    };
  }

  /**
   * SMS kodni tekshirish va sessiya yaratish
   */
  async verifyOtp(dto: OtpVerifyDto): Promise<{ user: User; accessToken: string }> {
    const { phone, code, fullName } = dto;
    const maxAttempts = this.configService.get<number>('OTP_MAX_ATTEMPTS', 5);
    const codeHash = this.hashCode(code);

    if (this.dbContext) {
      const rows = await this.dbContext.query<{ status: string; attempts_left: number }[]>(
        `SELECT * FROM auth_otp_verify_and_consume($1, $2, $3)`,
        [phone, codeHash, maxAttempts],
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
    } else {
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
          createdAt: true,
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

      if (codeHash !== otpRecord.codeHash) {
        otpRecord.attempts += 1;
        await this.otpRepository.save(otpRecord);
        throw new BadRequestException(`Noto'g'ri kod. Qolgan urinishlar: ${maxAttempts - otpRecord.attempts}`);
      }

      // Kod to'g'ri bo'lsa
      otpRecord.usedAt = new Date();
      await this.otpRepository.save(otpRecord);
    }

    // Foydalanuvchini topish yoki yangi bemor yaratish
    let user = this.usersService.findByPhonePublic
      ? await this.usersService.findByPhonePublic(phone)
      : await this.usersService.findByPhone(phone);
    if (!user) {
      user = await this.usersService.create({
        phone,
        fullName: fullName || `Bemor ${phone.slice(-4)}`,
        role: UserRole.PATIENT,
      });
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Foydalanuvchi hisobi faol emas');
    }

    const accessToken = this.generateToken(user);
    return { user, accessToken };
  }

  /**
   * Login va parol orqali kirish (Shifokor, Registrator, Admin yoki Bemor)
   */
  async login(dto: LoginDto): Promise<{ user: User; accessToken: string }> {
    const { password } = dto;
    const phone = normalizeUzPhone(dto.phone) || dto.phone.trim();

    const user = this.usersService.findByPhoneForLogin
      ? await this.usersService.findByPhoneForLogin(phone)
      : await this.usersService.findByPhone(phone, true);
    if (!user) {
      throw new UnauthorizedException('Telefon raqam yoki parol noto\'g\'ri');
    }

    if (!user.passwordHash) {
      throw new UnauthorizedException('Ushbu hisob uchun parol o\'rnatilmagan, SMS orqali kiring');
    }

    const isMatch = await argon2.verify(user.passwordHash, password);
    if (!isMatch) {
      throw new UnauthorizedException('Telefon raqam yoki parol noto\'g\'ri');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Foydalanuvchi hisobi bloklangan');
    }

    // Parol hash response'da qaytmasligi uchun
    delete user.passwordHash;

    const accessToken = this.generateToken(user);
    return { user, accessToken };
  }

  /**
   * Bemorning 2-chi va keyingi kirishi: Ism + Familiya + Parol (+ ixtiyoriy telefon)
   */
  async patientLogin(dto: PatientLoginDto): Promise<{ user: User; accessToken: string }> {
    const firstName = dto.firstName.trim();
    const lastName = dto.lastName.trim();
    let normalizedPhone: string | null = null;
    if (dto.phone && dto.phone.trim()) {
      normalizedPhone = normalizeUzPhone(dto.phone);
      if (!normalizedPhone) {
        throw new BadRequestException('Telefon raqami +998XXXXXXXXX formatida bo\'lishi kerak');
      }
    }

    let candidates: any[] = [];
    if (this.dbContext) {
      candidates = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_find_patients_for_name_login($1, $2, $3)`,
        [firstName, lastName, normalizedPhone],
      );
    } else {
      const fullName = `${firstName} ${lastName}`;
      const qb = this.usersService['userRepository']
        .createQueryBuilder('u')
        .addSelect('u.passwordHash')
        .where('u.role = :role', { role: UserRole.PATIENT })
        .andWhere(
          '((LOWER(u.firstName) = LOWER(:firstName) AND LOWER(u.lastName) = LOWER(:lastName)) OR LOWER(u.fullName) = LOWER(:fullName))',
          { firstName, lastName, fullName },
        );
      if (normalizedPhone) {
        qb.andWhere('u.phone = :phone', { phone: normalizedPhone });
      }
      const list = await qb.take(10).getMany();
      candidates = list.map((u: User) => ({
        id: u.id,
        phone: u.phone,
        password_hash: u.passwordHash,
        full_name: u.fullName,
        first_name: u.firstName,
        last_name: u.lastName,
        role: u.role,
        status: u.status,
        hospital_id: u.hospitalId,
        telegram_user_id: u.telegramUserId,
        telegram_chat_id: u.telegramChatId,
        must_change_password: u.mustChangePassword,
        created_at: u.createdAt,
        updated_at: u.updatedAt,
      }));
    }

    if (!candidates.length) {
      throw new UnauthorizedException('Ism, familiya yoki parol noto\'g\'ri');
    }

    const withPassword = candidates.filter((c) => Boolean(c.password_hash));
    if (!withPassword.length) {
      throw new UnauthorizedException(
        'Ushbu profilga hali parol o\'rnatilmagan. «Parol esdan chiqdimi?» orqali Telegram bilan tasdiqlab parol o\'rnating.',
      );
    }

    const matched: any[] = [];
    for (const candidate of withPassword) {
      const ok = await argon2.verify(candidate.password_hash, dto.password);
      if (ok) {
        matched.push(candidate);
      }
    }

    if (!matched.length) {
      throw new UnauthorizedException('Ism, familiya yoki parol noto\'g\'ri');
    }

    if (matched.length > 1 && !normalizedPhone) {
      throw new BadRequestException(
        'DISAMBIGUATE_PHONE:Bir xil ism-familiyali bir nechta profil topildi. Iltimos, telefon raqamingizni ham kiriting.',
      );
    }

    const r = matched[0];
    if (r.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Foydalanuvchi hisobi bloklangan');
    }

    const user: User = {
      id: r.id,
      phone: r.phone,
      fullName: r.full_name,
      firstName: r.first_name ?? undefined,
      lastName: r.last_name ?? undefined,
      role: r.role,
      status: r.status,
      hospitalId: r.hospital_id ?? undefined,
      telegramUserId: r.telegram_user_id ?? undefined,
      telegramChatId: r.telegram_chat_id ?? undefined,
      mustChangePassword: Boolean(r.must_change_password),
      createdAt: new Date(r.created_at),
      updatedAt: new Date(r.updated_at),
    };

    const accessToken = this.generateToken(user);
    return { user, accessToken };
  }

  /**
   * Bemor profilini (ism, familiya) va shaxsiy parolini (kamida 4 belgi) o'rnatish / yangilash
   */
  async setupPatientProfileAndPassword(
    userId: string,
    dto: PatientSetupPasswordDto,
  ): Promise<{ message: string; user: User }> {
    const actorUser = this.usersService.findByIdForJwt
      ? await this.usersService.findByIdForJwt(userId)
      : await this.usersService.findById(userId);

    if (!actorUser) {
      throw new UnauthorizedException('Foydalanuvchi topilmadi');
    }
    if (actorUser.role !== UserRole.PATIENT) {
      throw new ForbiddenException('Ushbu amal faqat bemor profili uchun');
    }

    let currentHash: string | null = null;
    let mustSet = Boolean(actorUser.mustChangePassword);

    if (this.dbContext) {
      const rows = await this.dbContext.query<
        { id: string; password_hash: string | null; status: UserStatus; must_change_password: boolean }[]
      >(`SELECT * FROM auth_find_user_password_by_id($1)`, [userId]);
      if (!rows.length) {
        throw new UnauthorizedException('Foydalanuvchi topilmadi');
      }
      if (rows[0].status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('Foydalanuvchi hisobi bloklangan');
      }
      currentHash = rows[0].password_hash;
      mustSet = Boolean(rows[0].must_change_password) || !currentHash;
    }

    if (mustSet && (!dto.newPassword || dto.newPassword.trim().length < 4)) {
      throw new BadRequestException(
        'Davom etish uchun kamida 4 belgili yangi parol o\'rnatishingiz shart',
      );
    }

    let newHash: string | null = null;
    if (dto.newPassword && dto.newPassword.trim().length > 0) {
      if (dto.newPassword.trim().length < 4) {
        throw new BadRequestException('Parol kamida 4 belgidan iborat bo\'lishi kerak');
      }

      if (!mustSet && currentHash) {
        if (!dto.currentPassword) {
          throw new BadRequestException('Parolni o\'zgartirish uchun joriy parolni kiriting');
        }
        const valid = await argon2.verify(currentHash, dto.currentPassword);
        if (!valid) {
          throw new BadRequestException('Joriy parol noto\'g\'ri');
        }
      }

      newHash = await argon2.hash(dto.newPassword.trim(), {
        type: argon2.argon2id,
        memoryCost: 2 ** 16,
        timeCost: 3,
      });
    }

    const firstName = dto.firstName?.trim() || null;
    const lastName = dto.lastName?.trim() || null;

    if (this.dbContext) {
      await this.dbContext.query(
        `SELECT auth_setup_patient_profile_password($1, $2, $3, $4)`,
        [userId, firstName, lastName, newHash],
      );
    } else {
      const updatePayload: Partial<User> = {};
      if (firstName) updatePayload.firstName = firstName;
      if (lastName) updatePayload.lastName = lastName;
      if (firstName && lastName) updatePayload.fullName = `${firstName} ${lastName}`;
      if (newHash) {
        updatePayload.passwordHash = newHash;
        updatePayload.mustChangePassword = false;
      }
      await this.usersService.update(userId, updatePayload);
    }

    const updatedUser = this.usersService.findByIdForJwt
      ? await this.usersService.findByIdForJwt(userId)
      : await this.usersService.findById(userId);

    if (!updatedUser) {
      throw new UnauthorizedException('Foydalanuvchi topilmadi');
    }
    delete updatedUser.passwordHash;

    return {
      message: 'Profil va parol muvaffaqiyatli saqlandi',
      user: updatedUser,
    };
  }

  /**
   * Profil rasmini yuklash (magic-byte tekshiruvi: JPG, PNG, WebP; <= 2 MB)
   */
  async uploadMyAvatar(
    userId: string,
    imageBase64: string,
  ): Promise<{ avatarUrl: string; user: User }> {
    const cleaned = imageBase64.trim().replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    if (!cleaned || cleaned.length > 3_000_000) {
      throw new BadRequestException('Rasm hajmi 2 MB dan oshmasligi kerak');
    }

    const buf = Buffer.from(cleaned, 'base64');
    if (buf.length === 0 || buf.length > 2 * 1024 * 1024) {
      throw new BadRequestException('Rasm hajmi 2 MB dan oshmasligi kerak');
    }

    let ext: 'jpg' | 'png' | 'webp' | null = null;
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      ext = 'jpg';
    } else if (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    ) {
      ext = 'png';
    } else if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      ext = 'webp';
    }

    if (!ext) {
      throw new BadRequestException('Faqat haqiqiy JPG, PNG yoki WebP rasm fayli qabul qilinadi');
    }

    const avatarDir = path.resolve(process.cwd(), 'storage', 'avatars');
    fs.mkdirSync(avatarDir, { recursive: true });

    const existingUser = this.usersService.findByIdForJwt
      ? await this.usersService.findByIdForJwt(userId)
      : await this.usersService.findById(userId);
    if (!existingUser) {
      throw new UnauthorizedException('Foydalanuvchi topilmadi');
    }

    const filename = `${randomUUID()}.${ext}`;
    const fullPath = path.join(avatarDir, filename);
    fs.writeFileSync(fullPath, buf);

    // Eski rasm faylini tozalash
    if (existingUser.avatarUrl && existingUser.avatarUrl.startsWith('/api/v1/auth/avatar/')) {
      const oldName = existingUser.avatarUrl.replace('/api/v1/auth/avatar/', '');
      if (/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(oldName)) {
        const oldPath = path.join(avatarDir, oldName);
        if (fs.existsSync(oldPath)) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // ignore cleanup errors
          }
        }
      }
    }

    const avatarUrl = `/api/v1/auth/avatar/${filename}`;
    if (this.dbContext) {
      await this.dbContext.query(`SELECT auth_update_user_avatar($1, $2)`, [userId, avatarUrl]);
    } else {
      await this.usersService.update(userId, { avatarUrl });
    }

    const updatedUser = this.usersService.findByIdForJwt
      ? await this.usersService.findByIdForJwt(userId)
      : await this.usersService.findById(userId);
    if (!updatedUser) {
      throw new UnauthorizedException('Foydalanuvchi topilmadi');
    }
    delete updatedUser.passwordHash;

    return { avatarUrl, user: updatedUser };
  }

  /**
   * Majburiy yoki ixtiyoriy parolni almashtirish (Argon2id)
   */
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<{ message: string; user: User }> {
    const actorUser = this.usersService.findByIdForJwt
      ? await this.usersService.findByIdForJwt(userId)
      : await this.usersService.findById(userId);
    if (
      actorUser?.role === UserRole.DOCTOR ||
      (actorUser?.role === UserRole.DIRECTOR && !actorUser?.mustChangePassword)
    ) {
      throw new ForbiddenException(
        'Ushbu rol uchun parolni o\'zgartirishga ruxsat yo\'q. Parolni faqat klinika admini o\'rnatadi.',
      );
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('Yangi parol joriy paroldan farq qilishi kerak');
    }

    let currentHash: string | null = null;
    if (this.dbContext) {
      const rows = await this.dbContext.query<
        { id: string; password_hash: string | null; status: UserStatus }[]
      >(`SELECT * FROM auth_find_user_password_by_id($1)`, [userId]);
      if (!rows.length) {
        throw new UnauthorizedException('Foydalanuvchi topilmadi');
      }
      if (rows[0].status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('Foydalanuvchi hisobi bloklangan');
      }
      currentHash = rows[0].password_hash;
    } else {
      const existing = await this.usersService.findById(userId);
      if (!existing) {
        throw new UnauthorizedException('Foydalanuvchi topilmadi');
      }
      currentHash = existing.passwordHash ?? null;
    }

    if (!currentHash) {
      throw new BadRequestException('Ushbu hisobda parol o\'rnatilmagan');
    }

    const valid = await argon2.verify(currentHash, dto.currentPassword);
    if (!valid) {
      throw new BadRequestException('Joriy parol noto\'g\'ri');
    }

    const newHash = await argon2.hash(dto.newPassword, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16,
      timeCost: 3,
    });

    if (this.dbContext) {
      await this.dbContext.query(`SELECT auth_update_password($1, $2)`, [userId, newHash]);
    } else {
      await this.usersService.update(userId, {
        passwordHash: newHash,
        mustChangePassword: false,
      });
    }

    const updatedUser = this.usersService.findByIdForJwt
      ? await this.usersService.findByIdForJwt(userId)
      : await this.usersService.findById(userId);

    if (!updatedUser) {
      throw new UnauthorizedException('Foydalanuvchi topilmadi');
    }
    delete updatedUser.passwordHash;
    return {
      message: 'Parol muvaffaqiyatli almashtirildi',
      user: updatedUser,
    };
  }

  /**
   * Yangi foydalanuvchi ro'yxatdan o'tkazish
   */
  async register(dto: RegisterDto): Promise<{ user: User; accessToken: string }> {
    const existing = this.usersService.findByPhonePublic
      ? await this.usersService.findByPhonePublic(dto.phone)
      : await this.usersService.findByPhone(dto.phone);
    if (existing) {
      throw new BadRequestException('Ushbu telefon raqami allaqachon ro\'yxatdan o\'tgan');
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16,
      timeCost: 3,
    });

    const user = await this.usersService.create({
      phone: dto.phone,
      fullName: dto.fullName,
      passwordHash,
      role: UserRole.PATIENT,
    });

    delete user.passwordHash;
    const accessToken = this.generateToken(user);
    return { user, accessToken };
  }

  private generateToken(user: User): string {
    const payload = {
      sub: user.id,
      phone: user.phone,
      role: user.role,
      hospitalId: user.hospitalId,
    };
    return this.jwtService.sign(payload);
  }

  private hashCode(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }
}
