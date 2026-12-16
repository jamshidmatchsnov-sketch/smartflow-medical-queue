import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestApp, cleanAppointments, getFutureWeekdayDateString, queryAsSuperAdmin, TestContext } from './helpers/test-setup';

describe('Qabulni Ko\'chirish (Reschedule) Testi (e2e)', () => {
  let ctx: TestContext;
  let appt1Id: string;
  let appt2Id: string;
  const testDate = getFutureWeekdayDateString(10);

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await cleanAppointments(ctx.dataSource);

    // Patient 1 qabuli (Slot 1: 09:00-09:20 Tashkent = 04:00-04:20 UTC)
    const res1 = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T04:00:00.000Z`,
        scheduledEnd: `${testDate}T04:20:00.000Z`,
      })
      .expect(201);
    appt1Id = res1.body.id;

    // Patient 2 qabuli (Slot 2: 09:20-09:40 Tashkent = 04:20-04:40 UTC)
    const res2 = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient2}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T04:20:00.000Z`,
        scheduledEnd: `${testDate}T04:40:00.000Z`,
      })
      .expect(201);
    appt2Id = res2.body.id;
  });

  it('Band bo\'lgan vaqtga ko\'chirmoqchi bo\'lsa 409 Conflict qaytadi', async () => {
    // Patient 1 o'z qabulini Patient 2 egallagan 04:20-04:40 slotiga ko'chirmoqchi
    const res = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/appointments/${appt1Id}/reschedule`)
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        scheduledStart: `${testDate}T04:20:00.000Z`,
        scheduledEnd: `${testDate}T04:40:00.000Z`,
      });

    expect(res.status).toBe(409);
    expect(res.body.message).toContain('allaqachon band');
  });

  it('Bo\'sh vaqtga ko\'chirish muvaffaqiyatli o\'tadi (200 OK)', async () => {
    // 10:00-10:20 Tashkent (05:00-05:20 UTC) bo'sh slot
    const res = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/appointments/${appt1Id}/reschedule`)
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        scheduledStart: `${testDate}T05:00:00.000Z`,
        scheduledEnd: `${testDate}T05:20:00.000Z`,
        notes: 'Vaqtim o\'zgardi',
      });

    expect(res.status).toBe(200);
    expect(new Date(res.body.scheduledStart).toISOString()).toBe(`${testDate}T05:00:00.000Z`);
    expect(new Date(res.body.scheduledEnd).toISOString()).toBe(`${testDate}T05:20:00.000Z`);
    expect(res.body.notes).toBe('Vaqtim o\'zgardi');

    // Eski vaqt (04:00-04:20) bo'shaganini tekshirish: endi Patient 2 o'sha vaqtga ko'chira oladi
    const resOldSlot = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/appointments/${appt2Id}/reschedule`)
      .set('Authorization', `Bearer ${ctx.tokens.patient2}`)
      .send({
        scheduledStart: `${testDate}T04:00:00.000Z`,
        scheduledEnd: `${testDate}T04:20:00.000Z`,
      });
    expect(resOldSlot.status).toBe(200);
  });

  it('Registrator bemor nomidan qabulni ko\'chira oladi va audit log yoziladi', async () => {
    const res = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/appointments/${appt1Id}/reschedule`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .send({
        scheduledStart: `${testDate}T06:00:00.000Z`,
        scheduledEnd: `${testDate}T06:20:00.000Z`,
        notes: 'Registrator tomonidan ko\'chirildi',
      });

    expect(res.status).toBe(200);

    // Audit log tekshirish
    const auditLogs = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT * FROM audit_logs WHERE action = 'RESCHEDULE_APPOINTMENT' AND resource_id = $1`,
      [appt1Id],
    );
    expect(auditLogs.length).toBe(1);
    expect(auditLogs[0].actor_id).toBe(ctx.registrarId);
  });

  it('Bekor qilingan (CANCELLED) qabulni ko\'chirib bo\'lmaydi (400 Bad Request)', async () => {
    // Avval bekor qilamiz
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/appointments/${appt1Id}/cancel`)
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({ cancelReason: 'Kelolmayman' })
      .expect(200);

    // Endi ko'chirishga urinamiz
    const res = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/appointments/${appt1Id}/reschedule`)
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        scheduledStart: `${testDate}T07:00:00.000Z`,
        scheduledEnd: `${testDate}T07:20:00.000Z`,
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('CANCELLED holatidagi qabulni ko\'chirib bo\'lmaydi');
  });
});

