import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { ConfigService } from '@nestjs/config';
import {
  createTestApp,
  cleanQueues,
  getFutureWeekdayDateString,
  queryAsSuperAdmin,
  TestContext,
} from './helpers/test-setup';
import { QueuesService } from '../src/modules/queues/queues.service';
import { OutboxService } from '../src/modules/outbox/outbox.service';
import { OutboxStatus, TicketStatus } from '../src/common/enums';

describe('S1 Xavfsizlik, RLS va Minimal Huquqlar Testlari (e2e)', () => {
  let ctx: TestContext;
  let queuesService: QueuesService;
  let outboxService: OutboxService;
  const testDate = getFutureWeekdayDateString(12);

  beforeAll(async () => {
    ctx = await createTestApp();
    queuesService = ctx.app.get(QueuesService);
    outboxService = ctx.app.get(OutboxService);
  });

  afterAll(async () => {
    await cleanQueues(ctx.dataSource);
    await ctx.app.close();
  });

  beforeEach(async () => {
    await cleanQueues(ctx.dataSource);
  });

  it('Baza ulanishi smartflow_app rolida ishlaydi (NOSUPERUSER, NOBYPASSRLS)', async () => {
    const rows = await ctx.dataSource.query(
      `SELECT current_user, u.usesuper, u.usebypassrls
       FROM pg_user u
       WHERE u.usename = current_user`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].current_user).toBe('smartflow_app');
    expect(rows[0].usesuper).toBe(false);
    expect(rows[0].usebypassrls).toBe(false);
  });

  it('Kontekst o\'rnatilmasa RLS sababli himoyalangan jadvallar 0 qator qaytaradi', async () => {
    // Avval Klinika 1 da qabul yaratamiz
    await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T04:00:00.000Z`,
        scheduledEnd: `${testDate}T04:20:00.000Z`,
      })
      .expect(201);

    // Kontekstsiz to'g'ridan-to'g'ri so'rovlar 0 qator qaytarishi shart
    const appts = await ctx.dataSource.query(`SELECT id FROM appointments`);
    const tickets = await ctx.dataSource.query(`SELECT id FROM queue_tickets`);
    const records = await ctx.dataSource.query(`SELECT id FROM medical_records`);
    const prescriptions = await ctx.dataSource.query(`SELECT id FROM prescriptions`);
    const otps = await ctx.dataSource.query(`SELECT id FROM otp_codes`);

    expect(appts).toHaveLength(0);
    expect(tickets).toHaveLength(0);
    expect(records).toHaveLength(0);
    expect(prescriptions).toHaveLength(0);
    expect(otps).toHaveLength(0);
  });

  it('Klinika A konteksti Klinika B qabul, navbat, shifokor va retseptlarini ko\'rmaydi va o\'zgartira olmaydi (DB RLS + HTTP)', async () => {
    // Klinika 1 va Klinika 2 da qabullar yaratamiz
    const appt1Res = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T04:30:00.000Z`,
        scheduledEnd: `${testDate}T04:50:00.000Z`,
      })
      .expect(201);

    const appt2Res = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctorClinic2Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T05:00:00.000Z`,
        scheduledEnd: `${testDate}T05:20:00.000Z`,
      })
      .expect(201);

    const appt1Id = appt1Res.body.id;
    const appt2Id = appt2Res.body.id;

    // Klinika 2 uchun tibbiy karta va retsept kiritamiz
    const medRec2 = await queryAsSuperAdmin(
      ctx.dataSource,
      `INSERT INTO medical_records (hospital_id, patient_id, doctor_id, appointment_id, diagnosis)
       VALUES ($1, $2, $3, $4, 'Test tashxis')
       RETURNING id`,
      [ctx.hospital2Id, ctx.patient1Id, ctx.doctorClinic2Id, appt2Id],
    );
    const medRec2Id = medRec2[0].id;

    const presc2 = await queryAsSuperAdmin(
      ctx.dataSource,
      `INSERT INTO prescriptions (medical_record_id, hospital_id, patient_id, doctor_id, drug_name)
       VALUES ($1, $2, $3, $4, 'Paratsetamol')
       RETURNING id`,
      [medRec2Id, ctx.hospital2Id, ctx.patient1Id, ctx.doctorClinic2Id],
    );
    const presc2Id = presc2[0].id;

    // Klinika 1 kontekstida bevosita SQL so'rovlar: faqat Klinika 1 ko'rinishi va Klinika 2 o'zgartirilmasligi kerak
    await ctx.dataSource.transaction(async (em) => {
      await em.query("SELECT set_config('app.current_user_id', $1, true)", [ctx.adminId]);
      await em.query("SELECT set_config('app.current_role', 'HOSPITAL_ADMIN', true)");
      await em.query("SELECT set_config('app.current_hospital_id', $1, true)", [ctx.hospital1Id]);

      const visibleAppts = await em.query(`SELECT id, hospital_id FROM appointments`);
      expect(visibleAppts.map((r: any) => r.id)).toContain(appt1Id);
      expect(visibleAppts.map((r: any) => r.id)).not.toContain(appt2Id);

      const visibleDoctors = await em.query(`SELECT id, hospital_id FROM doctors`);
      expect(visibleDoctors.some((d: any) => d.hospital_id === ctx.hospital2Id)).toBe(false);

      const visibleRecords = await em.query(`SELECT id FROM medical_records WHERE id = $1`, [medRec2Id]);
      expect(visibleRecords).toHaveLength(0);

      const visiblePresc = await em.query(`SELECT id FROM prescriptions WHERE id = $1`, [presc2Id]);
      expect(visiblePresc).toHaveLength(0);

      // Klinika 2 yozuvini o'zgartirish urinishi 0 ta qatorga ta'sir qilishi kerak
      const updateApptRes = await em.query(
        `UPDATE appointments SET status = 'CANCELLED' WHERE id = $1 RETURNING id`,
        [appt2Id],
      );
      expect(updateApptRes[1]).toBe(0);

      const updatePrescRes = await em.query(
        `UPDATE prescriptions SET drug_name = 'Hacked' WHERE id = $1 RETURNING id`,
        [presc2Id],
      );
      expect(updatePrescRes[1]).toBe(0);
    });

    // Klinika 2 yozuvlari o'zgarmaganini tekshirish
    const checkPresc2 = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT drug_name FROM prescriptions WHERE id = $1`,
      [presc2Id],
    );
    expect(checkPresc2[0].drug_name).toBe('Paratsetamol');

    // HTTP darajasida ham Klinika 1 admini faqat o'z klinikasi qabullarini ko'radi (Klinika 2 yashirin)
    const clinic1ApptsRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .expect(200);
    const apptsList = Array.isArray(clinic1ApptsRes.body)
      ? clinic1ApptsRes.body
      : clinic1ApptsRes.body.data || [];
    expect(apptsList.some((a: any) => a.id === appt1Id)).toBe(true);
    expect(
      apptsList.some((a: any) => a.id === appt2Id || a.hospitalId === ctx.hospital2Id),
    ).toBe(false);
  });

  it('PATIENT istalgan klinikadagi faqat o\'z yozuvlarini ko\'radi, boshqa bemornikini ko\'rmaydi', async () => {
    const p1Clinic1 = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T06:00:00.000Z`,
        scheduledEnd: `${testDate}T06:20:00.000Z`,
      })
      .expect(201);

    const p1Clinic2 = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctorClinic2Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T06:30:00.000Z`,
        scheduledEnd: `${testDate}T06:50:00.000Z`,
      })
      .expect(201);

    const p2Clinic1 = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient2}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T07:00:00.000Z`,
        scheduledEnd: `${testDate}T07:20:00.000Z`,
      })
      .expect(201);

    await ctx.dataSource.transaction(async (em) => {
      await em.query("SELECT set_config('app.current_user_id', $1, true)", [ctx.patient1Id]);
      await em.query("SELECT set_config('app.current_role', 'PATIENT', true)");
      await em.query("SELECT set_config('app.current_hospital_id', '', true)");

      const rows = await em.query(`SELECT id, patient_id FROM appointments`);
      const ids = rows.map((r: any) => r.id);
      expect(ids).toContain(p1Clinic1.body.id);
      expect(ids).toContain(p1Clinic2.body.id);
      expect(ids).not.toContain(p2Clinic1.body.id);
    });
  });

  it('Connection pool ichida SET LOCAL konteksti keyingi so\'rovga oqib o\'tmaydi', async () => {
    // 1. Klinika 1 da qabul yaratamiz
    await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T07:30:00.000Z`,
        scheduledEnd: `${testDate}T07:50:00.000Z`,
      })
      .expect(201);

    // 2. Admin sifatida HTTP so'rov bajaramiz (bu RlsTransactionInterceptor orqali hospital1Id o'rnatadi)
    await request(ctx.app.getHttpServer())
      .get('/api/v1/admin/hospital')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .expect(200);

    // 3. Darhol keyingi toza tranzaksiyada kontekst bo'sh bo'lishi shart
    await ctx.dataSource.transaction(async (em) => {
      const settings = await em.query(
        `SELECT current_setting('app.current_role', true) AS role,
                current_setting('app.current_hospital_id', true) AS hospital_id`,
      );
      expect(settings[0].role || '').toBe('');
      expect(settings[0].hospital_id || '').toBe('');

      const appts = await em.query(`SELECT id FROM appointments`);
      expect(appts).toHaveLength(0);
    });
  });

  it('smartflow_app users.password_hash ni o\'qiy olmaydi, audit_logs ni o\'zgartira/o\'chira olmaydi va jadval o\'chira olmaydi', async () => {
    await expect(
      ctx.dataSource.query(`SELECT password_hash FROM users LIMIT 1`),
    ).rejects.toThrow();

    await expect(
      ctx.dataSource.query(`UPDATE audit_logs SET action = 'TAMPERED'`),
    ).rejects.toThrow();

    await expect(
      ctx.dataSource.query(`DELETE FROM audit_logs`),
    ).rejects.toThrow();

    await expect(
      ctx.dataSource.query(`DROP TABLE appointments`),
    ).rejects.toThrow();
  });

  it('Fon ishlari (grace period va outbox) smartflow_app bilan HTTP kontekstisiz to\'g\'ri ishlaydi', async () => {
    const queueRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/queues/doctor/${ctx.doctor1Id}`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .expect(200);
    const queueId = queueRes.body.queueId;

    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/check-in`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .send({ patientId: ctx.patient1Id })
      .expect(201);

    const callRes = await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/call-next`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(201);
    const ticketId = callRes.body.ticket.id;

    // Grace period tugaganini simulatsiya qilamiz
    await queryAsSuperAdmin(
      ctx.dataSource,
      `UPDATE queue_tickets SET called_at = $1, checked_in_at = NULL WHERE id = $2`,
      [new Date(Date.now() - 10 * 60 * 1000), ticketId],
    );

    const graceResult = await queuesService.processGracePeriodExpirations(new Date());
    expect(graceResult.skipped).toBe(1);

    const ticketAfter = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT status, skip_count FROM queue_tickets WHERE id = $1`,
      [ticketId],
    );
    expect([TicketStatus.SKIPPED, TicketStatus.WAITING]).toContain(ticketAfter[0].status);
    expect(Number(ticketAfter[0].skip_count)).toBeGreaterThanOrEqual(1);

    const outboxResult = await outboxService.processOutboxEvents();
    expect(outboxResult.succeeded).toBeGreaterThan(0);

    const outboxDone = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT status FROM outbox_events WHERE status = $1`,
      [OutboxStatus.DONE],
    );
    expect(outboxDone.length).toBeGreaterThan(0);
  });

  it('HTTP xavfsizlik: autentifikatsiyasiz POST (401), SQL in\'eksiya (400), noma\'lum maydon (400), Cookie + CSRF va Helmet', async () => {
    // 1. Tokensiz POST -> 401
    await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .send({ doctorId: ctx.doctor1Id })
      .expect(401);

    // 2. SQL in'eksiya urinishi (UUID parametri va query) -> 400
    const sqliRes = await request(ctx.app.getHttpServer())
      .get("/api/v1/queues/doctor/' OR '1'='1--")
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`);
    expect(sqliRes.status).toBe(400);

    // 3. Whitelist tashqarisidagi maydon (forbidNonWhitelisted) -> 400
    await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T08:00:00.000Z`,
        scheduledEnd: `${testDate}T08:20:00.000Z`,
        maliciousInjectedRole: 'SUPER_ADMIN',
      })
      .expect(400);

    // 4. Helmet xavfsizlik sarlavhalari
    const cfgRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/config')
      .expect(200);
    expect(cfgRes.headers['x-content-type-options']).toBe('nosniff');

    // 5. Cookie bayroqlari (HttpOnly, SameSite=Lax) va CSRF himoyasi
    const tempPhone = '+998907776655';
    const regRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        phone: tempPhone,
        fullName: 'CSRF Test Patient',
        password: 'StrongTestPassword123!',
      })
      .expect(201);

    const setCookies: string[] = Array.isArray(regRes.headers['set-cookie'])
      ? regRes.headers['set-cookie']
      : [regRes.headers['set-cookie']].filter(Boolean);

    const accessCookieLine = setCookies.find((c) => c.startsWith('access_token='));
    const csrfCookieLine = setCookies.find((c) => c.startsWith('csrf_token='));
    expect(accessCookieLine).toBeDefined();
    expect(accessCookieLine).toContain('HttpOnly');
    expect(accessCookieLine).toContain('SameSite=Lax');
    expect(csrfCookieLine).toBeDefined();

    const accessPair = accessCookieLine!.split(';')[0];
    const csrfPair = csrfCookieLine!.split(';')[0];
    const csrfValue = csrfPair.split('=')[1];

    // Cookie bilan mutatsiya X-CSRF-Token siz -> 403
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', [accessPair, csrfPair])
      .expect(403);

    // Mos X-CSRF-Token bilan -> 200
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', [accessPair, csrfPair])
      .set('X-CSRF-Token', csrfValue)
      .expect(200);

    await queryAsSuperAdmin(
      ctx.dataSource,
      `DELETE FROM users WHERE phone = $1`,
      [tempPhone],
    );
  });

  it('Tezlik cheklovi (ThrottlerGuard) me\'yordan oshganda 429 qaytaradi', async () => {
    const configService = ctx.app.get(ConfigService);
    const limit = Number(configService.get('THROTTLE_LIMIT', 60));

    let got429 = false;
    const targetRequests = limit + 5;
    for (let i = 0; i < targetRequests; i += 10) {
      const batchSize = Math.min(10, targetRequests - i);
      const batch = Array.from({ length: batchSize }, () =>
        request(ctx.app.getHttpServer()).get('/api/v1/auth/config'),
      );
      const results = await Promise.all(batch);
      if (results.some((r) => r.status === 429)) {
        got429 = true;
        break;
      }
    }

    expect(got429).toBe(true);
  });
});

