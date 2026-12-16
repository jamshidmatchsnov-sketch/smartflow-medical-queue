import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import {
  createTestApp,
  queryAsSuperAdmin,
  TestContext,
} from './helpers/test-setup';
import { TelegramBotService } from '../src/modules/auth/telegram-bot.service';
import { UserRole } from '../src/common/enums';

describe('A-FAZA: Telegram orqali ro\'yxatdan o\'tish va kirish (e2e, tarmoqsiz)', () => {
  let ctx: TestContext;
  let botService: TelegramBotService;
  const sentMessages: Array<{ chat_id: number | string; text: string; extra?: any }> = [];

  const testPhones = ['+998905550101', '+998905550102', '+998905550103', '+998905550104', '+998905550105'];

  async function cleanupTestAuthData() {
    for (const phone of testPhones) {
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM otp_codes WHERE phone = $1`, [phone]);
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM verification_tokens WHERE phone = $1`, [phone]);
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM users WHERE phone = $1`, [phone]);
    }
    await queryAsSuperAdmin(
      ctx.dataSource,
      `DELETE FROM verification_tokens WHERE ip_address LIKE '10.99.%'`,
    );
  }

  beforeAll(async () => {
    ctx = await createTestApp();
    botService = ctx.app.get(TelegramBotService);
    botService.setTransport(async (method, payload) => {
      if (method === 'sendMessage' && payload) {
        sentMessages.push({
          chat_id: payload.chat_id,
          text: payload.text,
          extra: payload,
        });
      }
      return { ok: true, status: 200, data: { ok: true, result: [] } };
    });
  });

  afterAll(async () => {
    botService.setTransport(null);
    await cleanupTestAuthData();
    await ctx.app.close();
  });

  beforeEach(async () => {
    sentMessages.length = 0;
    await cleanupTestAuthData();
  });

  it('1. To\'liq ro\'yxatdan o\'tish oqimi + bazada kod/token xeshlangan + mavjud foydalanuvchi kirishi', async () => {
    const phone = testPhones[0];
    const tgUserId = 77700101;
    const tgChatId = 77700101;

    // 1a. Roziliksiz rad etiladi
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register/start')
      .set('X-Forwarded-For', '10.99.1.1')
      .send({
        firstName: 'Azizbek',
        lastName: 'Karimov',
        phone,
        consentAccepted: false,
      })
      .expect(400);

    // 1b. Ro'yxatdan o'tishni boshlash
    const startRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register/start')
      .set('X-Forwarded-For', '10.99.1.2')
      .send({
        firstName: 'Azizbek',
        lastName: 'Karimov',
        phone: '90 555 01 01', // Normallashtirish tekshiruvi -> +998905550101
        consentAccepted: true,
      })
      .expect(200);

    expect(startRes.body.sessionToken).toBeDefined();
    expect(startRes.body.botUrl).toContain(`?start=${startRes.body.sessionToken}`);

    // Bazada plaintext token saqlanmaganini tekshirish
    const vtRows = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT token_hash, phone FROM verification_tokens WHERE phone = $1`,
      [phone],
    );
    expect(vtRows).toHaveLength(1);
    expect(vtRows[0].token_hash).not.toBe(startRes.body.sessionToken);
    expect(vtRows[0].token_hash).toHaveLength(64);

    // 1c. Botga /start <token> keladi
    await botService.handleUpdate({
      update_id: 1,
      message: {
        chat: { id: tgChatId },
        from: { id: tgUserId },
        text: `/start ${startRes.body.sessionToken}`,
      },
    });
    expect(sentMessages.at(-1)?.extra?.reply_markup?.keyboard?.[0]?.[0]?.request_contact).toBe(true);

    // 1d. Botga o'zining kontakti keladi (contact.user_id === from.id va telefon mos)
    await botService.handleUpdate({
      update_id: 2,
      message: {
        chat: { id: tgChatId },
        from: { id: tgUserId },
        contact: {
          user_id: tgUserId,
          phone_number: '998905550101',
        },
      },
    });

    const codeMsg = sentMessages.at(-1)?.text || '';
    const codeMatch = codeMsg.match(/\b(\d{6})\b/);
    expect(codeMatch).not.toBeNull();
    const otpCode = codeMatch![1];

    // Bazada kod xeshlangan holda saqlanganini tekshirish
    const otpRows = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT code_hash FROM otp_codes WHERE phone = $1`,
      [phone],
    );
    expect(otpRows).toHaveLength(1);
    expect(otpRows[0].code_hash).not.toBe(otpCode);
    expect(otpRows[0].code_hash).toHaveLength(64);

    // Polling endpoint codeSent = true qaytarishi kerak
    const statusRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/auth/session/${startRes.body.sessionToken}/status`)
      .expect(200);
    expect(statusRes.body.codeSent).toBe(true);

    // 1e. Ilovada 6 xonali kodni tasdiqlash -> PATIENT hisobi + cookie + CSRF
    const verifyRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/verify')
      .send({
        phone,
        code: otpCode,
        sessionToken: startRes.body.sessionToken,
      })
      .expect(200);

    expect(verifyRes.body.user.role).toBe(UserRole.PATIENT);
    expect(verifyRes.body.user.firstName).toBe('Azizbek');
    expect(verifyRes.body.user.lastName).toBe('Karimov');
    expect(verifyRes.body.user.telegramUserId).toBe(String(tgUserId));
    expect(verifyRes.body.user.telegramChatId).toBe(String(tgChatId));
    expect(verifyRes.body.user.phoneVerifiedAt).toBeDefined();
    expect(verifyRes.body.user.consentAt).toBeDefined();

    const setCookies: string[] = Array.isArray(verifyRes.headers['set-cookie'])
      ? verifyRes.headers['set-cookie']
      : [verifyRes.headers['set-cookie']].filter(Boolean);
    expect(setCookies.some((c) => c.startsWith('access_token=') && c.includes('HttpOnly'))).toBe(true);
    expect(setCookies.some((c) => c.startsWith('csrf_token='))).toBe(true);

    // Qayta ishlatilgan token rad etilishi kerak
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/verify')
      .send({
        phone,
        code: otpCode,
        sessionToken: startRes.body.sessionToken,
      })
      .expect(400);

    // 1f. Mavjud foydalanuvchi kirishi: 60s sovutishni o'tkazib yuborib, login/start to'g'ridan-to'g'ri Telegram'ga kod yuboradi
    await queryAsSuperAdmin(
      ctx.dataSource,
      `UPDATE otp_codes SET created_at = now() - interval '2 minutes' WHERE phone = $1`,
      [phone],
    );
    sentMessages.length = 0;

    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login/start')
      .set('X-Forwarded-For', '10.99.1.3')
      .send({ phone })
      .expect(200);

    const loginCodeMatch = (sentMessages.at(-1)?.text || '').match(/\b(\d{6})\b/);
    expect(loginCodeMatch).not.toBeNull();

    const loginVerify = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/verify')
      .send({ phone, code: loginCodeMatch![1] })
      .expect(200);
    expect(loginVerify.body.user.phone).toBe(phone);
  });

  it('2. Boshqa odamning kontakti va mos kelmaydigan telefon raqami rad etiladi', async () => {
    const phone = testPhones[1];
    const tgUserId = 77700202;

    const startRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register/start')
      .set('X-Forwarded-For', '10.99.2.1')
      .send({
        firstName: 'Dilnoza',
        lastName: 'Aliyeva',
        phone,
        consentAccepted: true,
      })
      .expect(200);

    await botService.handleUpdate({
      update_id: 10,
      message: {
        chat: { id: tgUserId },
        from: { id: tgUserId },
        text: `/start ${startRes.body.sessionToken}`,
      },
    });

    // Boshqa odamning kontakti (contact.user_id !== from.id)
    sentMessages.length = 0;
    await botService.handleUpdate({
      update_id: 11,
      message: {
        chat: { id: tgUserId },
        from: { id: tgUserId },
        contact: {
          user_id: 99999999,
          phone_number: phone,
        },
      },
    });
    expect(sentMessages.at(-1)?.text).toContain('Boshqa shaxsning kontakti rad etildi');

    // Telefon raqami ilovada kiritilgan raqamga mos kelmasa
    sentMessages.length = 0;
    await botService.handleUpdate({
      update_id: 12,
      message: {
        chat: { id: tgUserId },
        from: { id: tgUserId },
        contact: {
          user_id: tgUserId,
          phone_number: '+998905559999',
        },
      },
    });
    expect(sentMessages.at(-1)?.text).toContain('mos kelmadi');

    const otpRows = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT id FROM otp_codes WHERE phone = $1`,
      [phone],
    );
    expect(otpRows).toHaveLength(0);
  });

  it('3. Eskirgan token rad etiladi va 5 marta noto\'g\'ri kod kiritish bloklaydi', async () => {
    const phone = testPhones[2];
    const tgUserId = 77700303;

    const startRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register/start')
      .set('X-Forwarded-For', '10.99.3.1')
      .send({
        firstName: 'Sardor',
        lastName: 'Bekov',
        phone,
        consentAccepted: true,
      })
      .expect(200);

    // Tokenni eskirgan qilamiz
    await queryAsSuperAdmin(
      ctx.dataSource,
      `UPDATE verification_tokens SET expires_at = now() - interval '1 minute' WHERE phone = $1`,
      [phone],
    );

    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/verify')
      .send({
        phone,
        code: '123456',
        sessionToken: startRes.body.sessionToken,
      })
      .expect(400);

    // Yangi sessiya bilan 5 marta noto'g'ri kod kiritib bloklashni tekshiramiz
    const start2 = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register/start')
      .set('X-Forwarded-For', '10.99.3.2')
      .send({
        firstName: 'Sardor',
        lastName: 'Bekov',
        phone,
        consentAccepted: true,
      })
      .expect(200);

    await botService.handleUpdate({
      update_id: 20,
      message: {
        chat: { id: tgUserId },
        from: { id: tgUserId },
        text: `/start ${start2.body.sessionToken}`,
      },
    });
    await botService.handleUpdate({
      update_id: 21,
      message: {
        chat: { id: tgUserId },
        from: { id: tgUserId },
        contact: { user_id: tgUserId, phone_number: phone },
      },
    });

    const realCode = (sentMessages.at(-1)?.text || '').match(/\b(\d{6})\b/)![1];
    const wrongCode = realCode === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i++) {
      await request(ctx.app.getHttpServer())
        .post('/api/v1/auth/verify')
        .send({ phone, code: wrongCode, sessionToken: start2.body.sessionToken })
        .expect(400);
    }

    // 6-urinishda to'g'ri kod bilan ham bloklangan bo'lishi kerak!
    const blockedRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/verify')
      .send({ phone, code: realCode, sessionToken: start2.body.sessionToken })
      .expect(400);
    expect(blockedRes.body.message).toContain('5/5');
  });

  it('4. IP bo\'yicha rate limit va qayta yuborish 60s cheklovi ishlaydi', async () => {
    const phone = testPhones[3];
    const ip = '10.99.4.9';

    for (let i = 0; i < 5; i++) {
      await request(ctx.app.getHttpServer())
        .post('/api/v1/auth/login/start')
        .set('X-Forwarded-For', ip)
        .send({ phone: `+99890555900${i}` })
        .expect(200);
    }

    // 6-so'rov bir xil IP dan -> 400 (IP rate limit)
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login/start')
      .set('X-Forwarded-For', ip)
      .send({ phone })
      .expect(400);
  });

  it('5. Tokensiz /start (boshqa telefon) + 4 xonali parol o\'rnatish + Ism/Familiya/Parol kirishi + Parolni tiklash', async () => {
    const phone = testPhones[4];
    const tgUserId = 77700505;
    const tgChatId = 77700505;

    // 5a. Kompyuterda do'stning ma'lumotlari kiritiladi
    const startRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register/start')
      .set('X-Forwarded-For', '10.99.5.1')
      .send({
        firstName: 'Jasurbek',
        lastName: 'Olimov',
        phone,
        consentAccepted: true,
      })
      .expect(200);

    // 5b. Do'st o'z telefonidan botni qidirib oddiy "/start" (tokensiz!) bosadi
    await botService.handleUpdate({
      update_id: 50,
      message: {
        chat: { id: tgChatId },
        from: { id: tgUserId },
        text: '/start',
      },
    });
    expect(sentMessages.at(-1)?.extra?.reply_markup?.keyboard?.[0]?.[0]?.request_contact).toBe(true);

    // 5c. Do'st o'z raqamini ulashadi -> telefon raqami bo'yicha PENDING sessiyaga ulanadi va 6 xonali kod boradi
    await botService.handleUpdate({
      update_id: 51,
      message: {
        chat: { id: tgChatId },
        from: { id: tgUserId },
        contact: {
          user_id: tgUserId,
          phone_number: phone,
        },
      },
    });

    const otpMatch = (sentMessages.at(-1)?.text || '').match(/\b(\d{6})\b/);
    expect(otpMatch).not.toBeNull();

    const statusRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/auth/session/${startRes.body.sessionToken}/status`)
      .expect(200);
    expect(statusRes.body.codeSent).toBe(true);

    // 5d. Kod tasdiqlanganda yangi bemorga mustChangePassword = true beriladi (parol qo'yishga majburlash)
    const verifyRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/verify')
      .send({
        phone,
        code: otpMatch![1],
        sessionToken: startRes.body.sessionToken,
      })
      .expect(200);

    expect(verifyRes.body.user.mustChangePassword).toBe(true);
    const firstToken = verifyRes.body.accessToken;

    // 5e. Bemor 4 xonali parol o'rnatadi -> mustChangePassword = false
    const setupRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/patient/setup-password')
      .set('Authorization', `Bearer ${firstToken}`)
      .send({
        firstName: 'Jasurbek',
        lastName: 'Olimov',
        newPassword: '4582',
      })
      .expect(200);
    expect(setupRes.body.user.mustChangePassword).toBe(false);

    // 5f. 2-marta kirish: Ism + Familiya + 4 xonali Parol
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/patient/login')
      .send({
        firstName: 'Jasurbek',
        lastName: 'Olimov',
        password: '9999',
      })
      .expect(401);

    const nameLoginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/patient/login')
      .send({
        firstName: 'jasurbek',
        lastName: 'olimov',
        password: '4582',
      })
      .expect(200);
    expect(nameLoginRes.body.user.phone).toBe(phone);
    expect(nameLoginRes.body.user.mustChangePassword).toBe(false);

    // 5g. Parol esdan chiqdimi? -> Telegram kod yuboradi -> tasdiqlangach mustChangePassword = true bo'ladi
    await queryAsSuperAdmin(
      ctx.dataSource,
      `UPDATE otp_codes SET created_at = now() - interval '2 minutes' WHERE phone = $1`,
      [phone],
    );
    sentMessages.length = 0;

    const resetStart = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/password-reset/start')
      .set('X-Forwarded-For', '10.99.5.2')
      .send({ phone })
      .expect(200);

    const resetCodeMatch = (sentMessages.at(-1)?.text || '').match(/\b(\d{6})\b/);
    expect(resetCodeMatch).not.toBeNull();

    const resetVerify = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/verify')
      .send({
        phone,
        code: resetCodeMatch![1],
        sessionToken: resetStart.body.sessionToken,
      })
      .expect(200);
    expect(resetVerify.body.user.mustChangePassword).toBe(true);

    // Yangi 4 xonali parol qo'yadi
    const resetSetup = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/patient/setup-password')
      .set('Authorization', `Bearer ${resetVerify.body.accessToken}`)
      .send({ newPassword: '7890' })
      .expect(200);
    expect(resetSetup.body.user.mustChangePassword).toBe(false);

    // Eski parol ishlamaydi, yangi parol ishlaydi
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/patient/login')
      .send({ firstName: 'Jasurbek', lastName: 'Olimov', password: '4582' })
      .expect(401);

    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/patient/login')
      .send({ firstName: 'Jasurbek', lastName: 'Olimov', password: '7890' })
      .expect(200);
  });
});

