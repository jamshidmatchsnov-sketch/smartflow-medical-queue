import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestApp, cleanQueues, queryAsSuperAdmin, TestContext } from './helpers/test-setup';
import { UserRole } from '../src/common/enums';

function getFutureWeekdayDate(daysAhead = 4): { dateStr: string; startIso: string; endIso: string } {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  // Shanba/Yakshanba bo'lsa Dushanbaga surish
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  const dateStr = d.toISOString().slice(0, 10);
  return {
    dateStr,
    startIso: `${dateStr}T05:00:00.000Z`, // 10:00 Tashkent
    endIso: `${dateStr}T05:20:00.000Z`,
  };
}

describe('M1: Ko\'p klinikali model, DB cheklovlari va klinikalar izolyatsiyasi', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    if (ctx?.app) {
      await ctx.app.close();
    }
  });

  beforeEach(async () => {
    await cleanQueues(ctx.dataSource);
  });

  it('Bemorlarga faqat ACTIVE klinikalar va ularning shifokorlari ko\'rinadi (PENDING yashirin)', async () => {
    const hospRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals')
      .expect(200);

    const hospIds = hospRes.body.map((h: any) => h.id);
    expect(hospIds).toContain(ctx.hospital1Id);
    expect(hospIds).toContain(ctx.hospital2Id);
    expect(hospIds).not.toContain(ctx.pendingHospitalId);

    const docRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/doctors?limit=50')
      .expect(200);
    const docIds = docRes.body.data.map((d: any) => d.id);
    expect(docIds).toContain(ctx.doctor1Id);
    expect(docIds).toContain(ctx.doctorClinic2Id);
    expect(docIds).not.toContain(ctx.pendingDoctorId);

    // PENDING klinika shifokorini to'g'ridan-to'g'ri olish ham 404
    await request(ctx.app.getHttpServer())
      .get(`/api/v1/doctors/${ctx.pendingDoctorId}`)
      .expect(404);

    // PENDING klinika shifokoriga qabul yaratish rad etiladi
    const slot = getFutureWeekdayDate(5);
    const pendingBookRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.pendingDoctorId,
        type: 'SCHEDULED',
        scheduledStart: slot.startIso,
        scheduledEnd: slot.endIso,
      });
    expect([400, 404]).toContain(pendingBookRes.status);
  });

  it('Klinika izolyatsiyasi: Klinika 1 xodimi Klinika 2 ma\'lumotlariga kira olmaydi (403)', async () => {
    const clinic2ServiceId = 'e0000000-0000-4000-8000-000000000006';

    // 1. Klinika 1 admini Klinika 2 xizmatini tahrirlay/o'chira olmaydi (RLS 404 yoki RBAC 403)
    const patchSvcRes = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/services/${clinic2ServiceId}`)
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .send({ price: 999999 });
    expect([403, 404]).toContain(patchSvcRes.status);

    const delSvcRes = await request(ctx.app.getHttpServer())
      .delete(`/api/v1/services/${clinic2ServiceId}`)
      .set('Authorization', `Bearer ${ctx.tokens.admin}`);
    expect([403, 404]).toContain(delSvcRes.status);

    // 2. Klinika 1 admini Klinika 2 shifokori jadvaliga kira olmaydi
    const tplRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/doctors/${ctx.doctorClinic2Id}/schedule/templates`)
      .set('Authorization', `Bearer ${ctx.tokens.admin}`);
    expect([403, 404]).toContain(tplRes.status);

    // 3. Klinika 1 registratori Klinika 2 shifokoriga qabul yarata olmaydi
    const slot = getFutureWeekdayDate(6);
    const crossApptRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .send({
        doctorId: ctx.doctorClinic2Id,
        patientId: ctx.patient1Id,
        type: 'SCHEDULED',
        scheduledStart: slot.startIso,
        scheduledEnd: slot.endIso,
      });
    expect([403, 404]).toContain(crossApptRes.status);

    // 4. Klinika 2 registratori qabul yaratadi — Klinika 1 registratori uni ko'ra olmaydi
    const created2 = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.registrar2}`)
      .send({
        doctorId: ctx.doctorClinic2Id,
        patientId: ctx.patient1Id,
        type: 'SCHEDULED',
        scheduledStart: slot.startIso,
        scheduledEnd: slot.endIso,
      })
      .expect(201);

    const getAppt2Res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/appointments/${created2.body.id}`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`);
    expect([403, 404]).toContain(getAppt2Res.status);

    // GET /appointments faqat o'z klinikasini qaytaradi
    const list1 = await request(ctx.app.getHttpServer())
      .get('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .expect(200);
    expect(list1.body.map((a: any) => a.id)).not.toContain(created2.body.id);

    // 5. Klinika 1 registratori Klinika 2 navbatini boshqara olmaydi
    const queue2Res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/queues/doctor/${ctx.doctorClinic2Id}`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar2}`)
      .expect(200);

    const getQueue2Res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/queues/${queue2Res.body.queueId}`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`);
    expect([403, 404]).toContain(getQueue2Res.status);

    const callQueue2Res = await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queue2Res.body.queueId}/call-next`)
      .set('Authorization', `Bearer ${ctx.tokens.admin}`);
    expect([403, 404]).toContain(callQueue2Res.status);
  });

  it('DB cheklovlari: ikkinchi SUPER_ADMIN, bitta klinikada ikkinchi HOSPITAL_ADMIN va xodimda NULL hospital_id rad etiladi', async () => {
    // 1. Ikkinchi SUPER_ADMIN rad etilishi kerak
    await expect(
      queryAsSuperAdmin(
        ctx.dataSource,
        `INSERT INTO users (phone, full_name, role, status)
         VALUES ('+998909998877', 'Fake Super Admin', 'SUPER_ADMIN', 'ACTIVE')`,
      ),
    ).rejects.toThrow();

    // 2. Klinika 1 da ikkinchi HOSPITAL_ADMIN rad etilishi kerak
    await expect(
      queryAsSuperAdmin(
        ctx.dataSource,
        `INSERT INTO users (phone, full_name, role, status, hospital_id)
         VALUES ('+998909998866', 'Second Admin', 'HOSPITAL_ADMIN', 'ACTIVE', $1)`,
        [ctx.hospital1Id],
      ),
    ).rejects.toThrow();

    // 3. Xodim (DOCTOR/REGISTRAR/HOSPITAL_ADMIN) hospital_id NULL bilan yaratilmasligi kerak
    await expect(
      queryAsSuperAdmin(
        ctx.dataSource,
        `INSERT INTO users (phone, full_name, role, status, hospital_id)
         VALUES ('+998909998855', 'No Hospital Doctor', 'DOCTOR', 'ACTIVE', NULL)`,
      ),
    ).rejects.toThrow();

    // 4. Ochiq ro'yxatdan o'tish orqali SUPER_ADMIN yaratib bo'lmaydi (faqat PATIENT bo'ladi)
    const regRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        phone: '+998908887766',
        fullName: 'Privilege Test User',
        password: 'TestPassword123!',
        role: UserRole.SUPER_ADMIN,
      })
      .expect(201);

    expect(regRes.body.user.role).toBe(UserRole.PATIENT);
    await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM users WHERE phone = '+998908887766'`);
  });
});

