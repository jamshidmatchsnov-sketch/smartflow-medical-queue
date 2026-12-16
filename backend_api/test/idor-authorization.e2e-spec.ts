import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestApp, cleanAppointments, getFutureWeekdayDateString, queryAsSuperAdmin, TestContext } from './helpers/test-setup';

describe('IDOR va Obyekt Darajasidagi Avtorizatsiya Testi (e2e)', () => {
  let ctx: TestContext;
  let appointmentId: string;
  const testDate = getFutureWeekdayDateString(9);

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await cleanAppointments(ctx.dataSource);

    // Patient 1 nomidan qabul yaratish
    const res = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T04:00:00.000Z`,
        scheduledEnd: `${testDate}T04:20:00.000Z`,
        notes: 'Patient 1 qabuli',
      });

    expect(res.status).toBe(201);
    appointmentId = res.body.id;
  });

  it('Patient 1 o\'z qabulini ko\'ra oladi (200 OK)', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(appointmentId);
  });

  it('Patient 2 boshqa bemorning qabulini ko\'rmoqchi bo\'lsa 403 Forbidden oladi (IDOR himoyasi)', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${ctx.tokens.patient2}`);

    expect([403, 404]).toContain(res.status);
  });

  it('Patient 2 boshqa bemorning qabulini bekor qilmoqchi bo\'lsa 403 Forbidden oladi', async () => {
    const res = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/appointments/${appointmentId}/cancel`)
      .set('Authorization', `Bearer ${ctx.tokens.patient2}`)
      .send({ cancelReason: 'Buzg\'unchilik urinishi' });

    expect([403, 404]).toContain(res.status);
  });

  it('Patient 2 boshqa bemorning qabulini ko\'chirmoqchi bo\'lsa 403 Forbidden oladi', async () => {
    const res = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/appointments/${appointmentId}/reschedule`)
      .set('Authorization', `Bearer ${ctx.tokens.patient2}`)
      .send({
        scheduledStart: `${testDate}T05:00:00.000Z`,
        scheduledEnd: `${testDate}T05:20:00.000Z`,
      });

    expect([403, 404]).toContain(res.status);
  });

  it('Doctor 2 (begona shifokor) boshqa shifokor qabulini ko\'rmoqchi bo\'lsa 403 Forbidden oladi', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor2}`);

    expect(res.status).toBe(403);
    expect(res.body.message).toContain('Shifokor faqat o\'z qabullarini');
  });

  it('Doctor 1 (biriktirilgan shifokor) o\'z qabulini ko\'ra oladi (200 OK)', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(appointmentId);
  });

  it('Registrator va Admin istalgan qabulni ko\'ra oladi (200 OK)', async () => {
    const resReg = await request(ctx.app.getHttpServer())
      .get(`/api/v1/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`);
    expect(resReg.status).toBe(200);

    const resAdmin = await request(ctx.app.getHttpServer())
      .get(`/api/v1/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${ctx.tokens.admin}`);
    expect(resAdmin.status).toBe(200);
  });

  it('Registrator bemor nomidan qabul yaratganda patient tekshiriladi va audit log yoziladi', async () => {
    // 1. Mavjud bo'lmagan bemor bilan xato
    const resInvalid = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .send({
        doctorId: ctx.doctor1Id,
        patientId: '99999999-9999-4999-8999-999999999999',
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T06:00:00.000Z`,
        scheduledEnd: `${testDate}T06:20:00.000Z`,
      });
    expect(resInvalid.status).toBe(404);

    // 2. To'g'ri bemor (Patient 2) nomidan yaratish
    const resValid = await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .send({
        doctorId: ctx.doctor1Id,
        patientId: ctx.patient2Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T06:00:00.000Z`,
        scheduledEnd: `${testDate}T06:20:00.000Z`,
      });
    expect(resValid.status).toBe(201);
    expect(resValid.body.patientId).toBe(ctx.patient2Id);

    // Audit log yozilganini tekshirish
    const auditLogs = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT * FROM audit_logs WHERE action = 'CREATE_APPOINTMENT_FOR_PATIENT' AND resource_id = $1`,
      [resValid.body.id],
    );
    expect(auditLogs.length).toBe(1);
    expect(auditLogs[0].actor_id).toBe(ctx.registrarId);
  });
});

