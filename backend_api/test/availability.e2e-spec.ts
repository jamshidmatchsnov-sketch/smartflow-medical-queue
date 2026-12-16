import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestApp, cleanAppointments, getFutureWeekdayDateString, TestContext } from './helpers/test-setup';

describe('Shifokor Bo\'sh Slotlari (Availability) Testi (e2e)', () => {
  let ctx: TestContext;
  const testDate = getFutureWeekdayDateString(8);

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await cleanAppointments(ctx.dataSource);
  });

  it('Asia/Tashkent vaqti bo\'yicha slotlar to\'g\'ri UTC ga o\'giriladi (09:00 Tashkent = 04:00 UTC)', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/doctors/${ctx.doctor1Id}/availability?date=${testDate}`)
      .expect(200);

    const slots = res.body;
    expect(Array.isArray(slots)).toBe(true);
    expect(slots.length).toBeGreaterThan(0);

    // Birinchi slot 09:00 Tashkent = 04:00 UTC
    const firstSlot = slots[0];
    expect(firstSlot.localStartTime).toBe('09:00');
    expect(firstSlot.localEndTime).toBe('09:20');
    expect(firstSlot.startTime).toBe(`${testDate}T04:00:00.000Z`);
    expect(firstSlot.endTime).toBe(`${testDate}T04:20:00.000Z`);

    // Oxirgi slot (shablon 17:00 gacha, demak oxirgi 16:40-17:00)
    const lastSlot = slots[slots.length - 1];
    expect(lastSlot.localStartTime).toBe('16:40');
    expect(lastSlot.localEndTime).toBe('17:00');
    expect(lastSlot.startTime).toBe(`${testDate}T11:40:00.000Z`);
    expect(lastSlot.endTime).toBe(`${testDate}T12:00:00.000Z`);
  });

  it('Tanaffus (BREAK) qo\'shilganda shu oraliqdagi slotlar ro\'yxatdan chiqariladi', async () => {
    // 13:00 dan 14:00 gacha tanaffus qo'shamiz (Admin orqali)
    const excRes = await request(ctx.app.getHttpServer())
      .post(`/api/v1/doctors/${ctx.doctor1Id}/schedule/exceptions`)
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .send({
        exceptionDate: testDate,
        exceptionType: 'BREAK',
        startTime: '13:00',
        endTime: '14:00',
        reason: 'Tushlik tanaffusi',
      });
    expect(excRes.status).toBe(201);

    const res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/doctors/${ctx.doctor1Id}/availability?date=${testDate}`)
      .expect(200);

    const slots = res.body;

    // 13:00 dan 14:00 gacha oraliqdagi birorta slot qolmagan bo'lishi kerak
    const breakSlots = slots.filter(
      (s: any) =>
        (s.localStartTime >= '13:00' && s.localStartTime < '14:00') ||
        (s.localEndTime > '13:00' && s.localEndTime <= '14:00'),
    );

    expect(breakSlots.length).toBe(0);

    // 12:40-13:00 va 14:00-14:20 slotlari esa mavjud bo'lishi kerak
    expect(slots.some((s: any) => s.localStartTime === '12:40')).toBe(true);
    expect(slots.some((s: any) => s.localStartTime === '14:00')).toBe(true);
  });

  it('Band qilingan qabul vaqti slotlar orasidan chiqariladi', async () => {
    // 10:00-10:20 (05:00-05:20 UTC) slotini band qilamiz
    await request(ctx.app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({
        doctorId: ctx.doctor1Id,
        type: 'SCHEDULED',
        scheduledStart: `${testDate}T05:00:00.000Z`,
        scheduledEnd: `${testDate}T05:20:00.000Z`,
      })
      .expect(201);

    const res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/doctors/${ctx.doctor1Id}/availability?date=${testDate}`)
      .expect(200);

    const slots = res.body;
    expect(slots.some((s: any) => s.localStartTime === '10:00')).toBe(false);
    expect(slots.some((s: any) => s.localStartTime === '10:20')).toBe(true);
  });

  it('Dam olish kuni (DAY_OFF) bo\'lsa bo\'sh ro\'yxat qaytadi', async () => {
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/doctors/${ctx.doctor1Id}/schedule/exceptions`)
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .send({
        exceptionDate: testDate,
        exceptionType: 'DAY_OFF',
        reason: 'Dam olish',
      })
      .expect(201);

    const res = await request(ctx.app.getHttpServer())
      .get(`/api/v1/doctors/${ctx.doctor1Id}/availability?date=${testDate}`)
      .expect(200);

    expect(res.body).toEqual([]);
  });
});

