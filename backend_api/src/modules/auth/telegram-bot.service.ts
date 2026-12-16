import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan, IsNull } from 'typeorm';
import { createHash, randomInt } from 'crypto';
import {
  VerificationToken,
  VerificationStatus,
} from './verification-token.entity';
import { OtpCode } from './otp-code.entity';
import { User } from '../users/user.entity';
import { DbContextService } from '../../database/db-context.service';
import { normalizeUzPhone } from '../../common/utils/phone.util';

export type TelegramTransportFn = (
  method: string,
  payload?: Record<string, any>,
) => Promise<{ ok: boolean; status: number; data?: any }>;

@Injectable()
export class TelegramBotService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramBotService.name);
  private isPolling = false;
  private pollingOffset = 0;
  private abortController: AbortController | null = null;
  private customTransport: TelegramTransportFn | null = null;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(VerificationToken)
    private readonly tokenRepository: Repository<VerificationToken>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @Optional()
    private readonly dbContext?: DbContextService,
    @Optional()
    @InjectRepository(OtpCode)
    private readonly otpRepository?: Repository<OtpCode>,
  ) {}

  /** Testlar uchun tarmoqsiz soxta Telegram klienti ulash */
  public setTransport(transport: TelegramTransportFn | null) {
    this.customTransport = transport;
  }

  private get botToken(): string | undefined {
    return this.configService.get<string>('TELEGRAM_BOT_TOKEN')?.trim();
  }

  private get telegramMode(): string {
    return (
      this.configService.get<string>('TELEGRAM_MODE', 'polling')?.trim().toLowerCase() ||
      'polling'
    );
  }

  private get apiUrl(): string {
    return `https://api.telegram.org/bot${this.botToken}`;
  }

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    if (this.telegramMode !== 'polling') {
      this.logger.log(`Telegram bot rejimi: ${this.telegramMode} (polling ishga tushirilmadi).`);
      return;
    }
    const token = this.botToken;
    if (!token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN ko\'rsatilmagan — Telegram bot polling o\'chiq.');
      return;
    }
    this.logger.log('Telegram bot xizmati ishga tushirilmoqda (long polling)...');
    this.startPolling();
  }

  onModuleDestroy() {
    this.stopPolling();
  }

  startPolling() {
    if (this.isPolling) return;
    this.isPolling = true;
    this.abortController = new AbortController();
    void this.pollLoop();
  }

  stopPolling() {
    this.isPolling = false;
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.logger.log('Telegram bot polling to\'xtatildi.');
  }

  private async pollLoop() {
    while (this.isPolling) {
      try {
        await this.fetchUpdates();
      } catch (err: any) {
        if (!this.isPolling) break;
        const msg = String(err?.message || 'Noma\'lum xato');
        if (msg.includes('409')) {
          this.logger.warn(
            'Telegram polling 409 konflikti: bot boshqa jarayonda yoki webhook rejimida ishlamoqda. 10 soniyadan keyin qayta uriniladi.',
          );
          await new Promise((r) => setTimeout(r, 10000));
        } else {
          this.logger.error(`Telegram polling xatosi: ${msg}`);
          await new Promise((r) => setTimeout(r, 4000));
        }
      }
    }
  }

  private async fetchUpdates() {
    if (!this.botToken && !this.customTransport) return;

    let status = 200;
    let data: any = null;

    if (this.customTransport) {
      const result = await this.customTransport('getUpdates', {
        offset: this.pollingOffset,
        timeout: 20,
      });
      status = result.status;
      data = result.data;
    } else {
      const timeoutSignal = AbortSignal.timeout(30000);
      const signal = this.abortController?.signal
        ? AbortSignal.any([this.abortController.signal, timeoutSignal])
        : timeoutSignal;
      const res = await fetch(
        `${this.apiUrl}/getUpdates?offset=${this.pollingOffset}&timeout=20`,
        {
          signal,
        },
      );
      status = res.status;
      if (status === 409) {
        throw new Error('Telegram API HTTP 409 Conflict');
      }
      if (!res.ok) {
        throw new Error(`Telegram API HTTP ${status}`);
      }
      data = await res.json();
    }

    if (status === 409) {
      throw new Error('Telegram API HTTP 409 Conflict');
    }

    if (!data?.ok || !Array.isArray(data.result)) return;

    for (const update of data.result) {
      this.pollingOffset = update.update_id + 1;
      await this.handleUpdate(update);
    }
  }

  public async handleUpdate(update: any) {
    const msg = update?.message;
    if (!msg) return;

    const chatId = msg.chat?.id;
    const fromId = msg.from?.id ? String(msg.from.id) : null;
    if (!chatId || !fromId) return;

    if (msg.contact) {
      await this.handleContactMessage(chatId, fromId, msg.contact);
      return;
    }

    const text: string = String(msg.text || '').trim();
    if (text.startsWith('/start')) {
      const parts = text.split(/\s+/);
      const rawToken = parts.length > 1 ? parts[1].trim() : null;
      await this.handleStartCommand(chatId, fromId, rawToken);
      return;
    }

    if (text.startsWith('/help')) {
      await this.sendMessage(
        chatId,
        'SmartFlow yordam:\n\n' +
          '1. SmartFlow veb-ilovasida ism, familiya va telefon raqamingizni kiriting.\n' +
          '2. «Telegram\'da tasdiqlash» tugmasini bosib ushbu botga o\'ting va Start bosing.\n' +
          '3. «Raqamingizni ulashing» tugmasi orqali o\'z telefon raqamingizni yuboring.\n' +
          '4. Bot yuborgan 6 xonali kodni ilovaga kiriting.\n\n' +
          'Kod 5 daqiqa amal qiladi. Uni hech kimga bermang.',
      );
      return;
    }

    await this.sendMessage(
      chatId,
      'SmartFlow tibbiy platformasiga xush kelibsiz! Ro\'yxatdan o\'tish yoki kirish uchun ilovadagi havola orqali /start bosing. Yordam uchun: /help',
    );
  }

  private async handleStartCommand(
    chatId: number,
    fromId: string,
    rawToken: string | null,
  ) {
    if (!rawToken) {
      await this.sendMessage(
        chatId,
        'Assalomu alaykum! SmartFlow tasdiqlash botiga xush kelibsiz.\n\n' +
          'Agar veb-ilovada telefon raqamingizni kiritgan bo\'lsangiz, 6 xonali tasdiqlash kodini olish uchun pastdagi «Raqamingizni ulashing» tugmasini bosing:',
        {
          reply_markup: {
            keyboard: [
              [
                {
                  text: 'Raqamingizni ulashing',
                  request_contact: true,
                },
              ],
            ],
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        },
      );
      return;
    }

    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    let tokenRecord: Partial<VerificationToken> | null = null;
    if (this.dbContext) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_vt_get_session($1)`,
        [tokenHash],
      );
      if (rows.length) {
        tokenRecord = {
          id: rows[0].id,
          phone: rows[0].phone,
          status: rows[0].status,
          expiresAt: new Date(rows[0].expires_at),
        };
      }
    } else {
      tokenRecord = await this.tokenRepository.findOne({
        where: { tokenHash },
      });
    }

    if (!tokenRecord) {
      await this.sendMessage(
        chatId,
        'Tasdiqlash havolasi topilmadi yoki noto\'g\'ri. Iltimos, ilovadan qaytadan urinib ko\'ring.',
      );
      return;
    }

    if (tokenRecord.status === VerificationStatus.USED) {
      await this.sendMessage(
        chatId,
        'Ushbu havola allaqachon ishlatilgan. Ilovaga qaytib yangi tasdiqlash havolasini oling.',
      );
      return;
    }

    if (
      tokenRecord.status === VerificationStatus.EXPIRED ||
      (tokenRecord.expiresAt && tokenRecord.expiresAt < new Date())
    ) {
      if (this.dbContext) {
        await this.dbContext.query(
          `SELECT auth_vt_mark_status($1, $2, $3)`,
          [tokenRecord.id, VerificationStatus.EXPIRED, null],
        );
      } else {
        tokenRecord.status = VerificationStatus.EXPIRED;
        await this.tokenRepository.save(tokenRecord as VerificationToken);
      }
      await this.sendMessage(
        chatId,
        'Tasdiqlash havolasining muddati tugagan (5 daqiqa). Iltimos, ilovadan yangi havola oling.',
      );
      return;
    }

    // Token yaroqli: Telegram foydalanuvchi va chat ID sini bog'lab qo'yamiz
    if (this.dbContext) {
      await this.dbContext.query(
        `SELECT auth_vt_attach_tg_chat($1, $2, $3)`,
        [tokenHash, fromId, String(chatId)],
      );
    } else {
      tokenRecord.telegramUserId = fromId;
      tokenRecord.telegramChatId = String(chatId);
      await this.tokenRepository.save(tokenRecord as VerificationToken);
    }

    await this.sendMessage(
      chatId,
      'SmartFlow tasdiqlash.\n\nDavom etish uchun pastdagi tugmani bosib o\'z telefon raqamingizni ulashing:',
      {
        reply_markup: {
          keyboard: [
            [
              {
                text: 'Raqamingizni ulashing',
                request_contact: true,
              },
            ],
          ],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      },
    );
  }

  public async handleContactMessage(chatId: number, fromId: string, contact: any) {
    // 1. QAT'IY ANTI-SPOOFING: faqat o'zining Telegram kontakti qabul qilinadi
    const contactUserId = contact?.user_id ? String(contact.user_id) : null;
    if (!contactUserId || contactUserId !== fromId) {
      await this.sendMessage(
        chatId,
        'Boshqa shaxsning kontakti rad etildi. Xavfsizlik uchun faqat «Raqamingizni ulashing» tugmasi orqali o\'z raqamingizni yuboring.',
        { reply_markup: { remove_keyboard: true } },
      );
      return;
    }

    // 2. Telefon raqamini +998XXXXXXXXX ko'rinishida normallashtirish
    const phone = normalizeUzPhone(contact?.phone_number);
    if (!phone) {
      await this.sendMessage(
        chatId,
        'Faqat O\'zbekiston (+998) telefon raqamlari qo\'llab-quvvatlanadi.',
        { reply_markup: { remove_keyboard: true } },
      );
      return;
    }

    // 3. Telefon raqami bo'yicha rate limit (1 daqiqada max 5)
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
    let recentPhoneChecks = 0;
    if (this.dbContext) {
      const cntRows = await this.dbContext.query<{ phone_count: number }[]>(
        `SELECT * FROM auth_vt_count_recent($1, $2, $3)`,
        [null, phone, oneMinuteAgo],
      );
      recentPhoneChecks = Number(cntRows[0]?.phone_count || 0);
    } else {
      recentPhoneChecks = await this.tokenRepository.count({
        where: { phone, createdAt: MoreThan(oneMinuteAgo) },
      });
    }
    if (recentPhoneChecks >= 5) {
      await this.sendMessage(
        chatId,
        'Ushbu raqam bo\'yicha juda ko\'p urinish bo\'ldi. Iltimos, 1 daqiqa kutib qayta urinib ko\'ring.',
        { reply_markup: { remove_keyboard: true } },
      );
      return;
    }

    // 4. Faol PENDING sessiyani topish (avval ?start=<token> orqali bog'langanini, bo'lmasa shu telefon raqami uchun ochilganini)
    let pendingToken: { id: string; phone?: string | null; purpose?: string } | null = null;
    if (this.dbContext) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_vt_find_pending_by_tg($1)`,
        [fromId],
      );
      if (rows.length) {
        pendingToken = {
          id: rows[0].id,
          phone: rows[0].phone,
          purpose: rows[0].purpose,
        };
      } else {
        const phoneRows = await this.dbContext.query<any[]>(
          `SELECT * FROM auth_vt_find_pending_by_phone($1)`,
          [phone],
        );
        if (phoneRows.length) {
          pendingToken = {
            id: phoneRows[0].id,
            phone: phoneRows[0].phone,
            purpose: phoneRows[0].purpose,
          };
        }
      }
    } else {
      let rec = await this.tokenRepository.findOne({
        where: {
          telegramUserId: fromId,
          status: VerificationStatus.PENDING,
          expiresAt: MoreThan(new Date()),
        },
        order: { createdAt: 'DESC' },
      });
      if (!rec) {
        rec = await this.tokenRepository.findOne({
          where: {
            phone,
            telegramUserId: IsNull(),
            status: VerificationStatus.PENDING,
            expiresAt: MoreThan(new Date()),
          },
          order: { createdAt: 'DESC' },
        });
      }
      if (rec) {
        pendingToken = { id: rec.id, phone: rec.phone, purpose: rec.purpose };
      }
    }

    if (!pendingToken) {
      await this.sendMessage(
        chatId,
        'Tasdiqlash sessiyasi topilmadi yoki 5 daqiqalik muddati tugagan.\n\nAvval SmartFlow ilovasida ism-familiya va telefon raqamingizni kiriting, so\'ng yana «Raqamingizni ulashing» tugmasini bosing.',
        {
          reply_markup: {
            keyboard: [
              [
                {
                  text: 'Raqamingizni ulashing',
                  request_contact: true,
                },
              ],
            ],
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        },
      );
      return;
    }

    // 5. Kiritilgan telefon raqami Telegram raqamiga tengligini tekshirish
    if (pendingToken.phone) {
      const expectedPhone = normalizeUzPhone(pendingToken.phone) || pendingToken.phone;
      if (expectedPhone !== phone) {
        await this.sendMessage(
          chatId,
          'Ilovada kiritilgan telefon raqami Telegram hisobingizdagi raqamga mos kelmadi. Iltimos, ilovaga o\'z raqamingizni to\'g\'ri kiriting va qaytadan urinib ko\'ring.',
          { reply_markup: { remove_keyboard: true } },
        );
        return;
      }
    }

    // 6. 1 Telegram akkaunt = 1 telefon raqami tekshiruvi
    let existingByTg: { phone: string } | null = null;
    let existingByPhone: { telegramUserId?: string | null; telegramId?: string | null } | null =
      null;
    if (this.dbContext) {
      const tgRows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_find_user_by_tg_any($1, $2)`,
        [fromId, String(chatId)],
      );
      if (tgRows.length) existingByTg = { phone: tgRows[0].phone };
      const phRows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_find_user_profile_by_phone($1)`,
        [phone],
      );
      if (phRows.length) {
        existingByPhone = {
          telegramId: phRows[0].telegram_id,
          telegramUserId: phRows[0].telegram_user_id,
        };
      }
    } else {
      existingByTg = await this.userRepository.findOne({ where: { telegramId: fromId } });
      existingByPhone = await this.userRepository.findOne({ where: { phone } });
    }

    if (existingByTg && existingByTg.phone !== phone) {
      await this.sendMessage(
        chatId,
        'Ushbu Telegram hisobi boshqa telefon raqamiga bog\'langan. Bitta Telegram hisobi faqat bitta raqamga bog\'lanishi mumkin.',
        { reply_markup: { remove_keyboard: true } },
      );
      return;
    }

    const boundTg = existingByPhone?.telegramUserId || existingByPhone?.telegramId;
    if (boundTg && boundTg !== fromId) {
      await this.sendMessage(
        chatId,
        'Ushbu telefon raqami boshqa Telegram hisobiga bog\'langan.',
        { reply_markup: { remove_keyboard: true } },
      );
      return;
    }

    // 7. 6 xonali tasdiqlash kodini yaratish, xeshlash (5 daqiqa TTL) va bazaga saqlash
    const otpCode = randomInt(100000, 1000000).toString();
    const otpHash = createHash('sha256').update(otpCode).digest('hex');
    const otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000);

    if (this.dbContext) {
      await this.dbContext.query(`SELECT auth_otp_create($1, $2, $3)`, [
        phone,
        otpHash,
        otpExpiresAt,
      ]);
      await this.dbContext.query(
        `SELECT auth_vt_mark_code_sent($1, $2, $3, $4)`,
        [pendingToken.id, phone, fromId, String(chatId)],
      );
    } else {
      if (this.otpRepository) {
        await this.otpRepository.delete({ phone, usedAt: IsNull() });
        await this.otpRepository.save(
          this.otpRepository.create({
            phone,
            codeHash: otpHash,
            attempts: 0,
            expiresAt: otpExpiresAt,
          }),
        );
      }
      await this.tokenRepository.update(pendingToken.id, {
        phone,
        telegramUserId: fromId,
        telegramChatId: String(chatId),
        status: VerificationStatus.VERIFIED,
        codeSentAt: new Date(),
      });
    }

    // 8. 6 xonali kodni foydalanuvchining Telegram chatiga yuborish (kod logga tushmaydi!)
    await this.sendCodeToChat(chatId, otpCode);
    this.logger.log('[Telegram Auth] Raqam tasdiqlandi va bir martalik kod yuborildi.');
  }

  public async sendCodeToChat(chatId: number | string, code: string) {
    await this.sendMessage(
      chatId,
      `SmartFlow tasdiqlash kodi: ${code}\n\nKod 5 daqiqa amal qiladi. Uni hech kimga bermang.`,
      { reply_markup: { remove_keyboard: true } },
    );
  }

  public async sendMessage(chatId: number | string, text: string, extra: any = {}) {
    if (this.customTransport) {
      await this.customTransport('sendMessage', {
        chat_id: chatId,
        text,
        ...extra,
      });
      return;
    }

    if (!this.botToken) return;

    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await fetch(`${this.apiUrl}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            ...extra,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok) {
          return;
        }
        this.logger.warn(`Telegram sendMessage HTTP ${res.status} (urinish ${attempt}/${maxAttempts})`);
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          return;
        }
      } catch (err: any) {
        this.logger.error(
          `Telegram xabar yuborishda xatolik (${attempt}/${maxAttempts}): ${err?.message || 'noma\'lum'}`,
        );
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 600));
      }
    }
  }
}
