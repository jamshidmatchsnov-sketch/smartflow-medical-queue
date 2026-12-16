import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestApp, cleanAppointments, getFutureWeekdayDateString, queryAsSuperAdmin, TestContext } from './helpers/test-setup';

describe('AT-01: Parallel Bronlash Konkurentlik Testi (e2e)', () => {
  let ctx: TestContext;
  const futureDate = getFutureWeekdayDateString(7);

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await cleanAppointments(ctx.dataSource);
  });

  it('bir xil shifokor va slotga 10 ta parallel so\'rov (Promise.all): faqat 1 tasi 201 Created, 9 tasi 409 Conflict', async () => {
    const slotStart = `${futureDate}T04:00:00.000Z`; // Tashkent: 09:00
    const slotEnd = `${futureDate}T04:20:00.000Z`;   // Tashkent: 09:20

    // 10 ta turli bemorlar nomidan parallel so'rovlar tayyorlash
    const requests = Array.from({ length: 10 }, (_, i) => {
      const patientNum = (i + 1).toString().padStart(2, '0');
      const patientId = `f0000000-0000-4000-8000-0000000000${patientNum}`;
      const token = ctx.jwtService.sign({
        sub: patientId,
        role: 'PATIENT',
        hospitalId: 'a0000000-0000-4000-8000-000000000001',
      });

      return request(ctx.app.getHttpServer())
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${token}`)
        .send({
          doctorId: ctx.doctor1Id,
          type: 'SCHEDULED',
          scheduledStart: slotStart,
          scheduledEnd: slotEnd,
          notes: `Parallel test bronlash #${i + 1}`,
        });
    });

    // 10 ta so'rovni bir vaqtda parallel yuborish
    const responses = await Promise.all(requests);

    const statuses = responses.map((r) => r.status);
    const successCount = statuses.filter((s) => s === 201).length;
    const conflictCount = statuses.filter((s) => s === 409).length;

    console.log(`AT-01 Natijalari: 201=${successCount}, 409=${conflictCount}, Boshqalar=${JSON.stringify(statuses.filter((s) => s !== 201 && s !== 409))}`);

    // Qat'iy talab: aynan 1 ta 201 va aynan 9 ta 409
    expect(successCount).toBe(1);
    expect(conflictCount).toBe(9);
    expect(statuses.length).toBe(10);

    // Bazada faqat 1 ta yozuv borligini tekshirish
    const countInDb = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT count(*) FROM appointments 
       WHERE doctor_id = $1 
         AND scheduled_start = $2 
         AND status NOT IN ('CANCELLED', 'RESCHEDULED')`,
      [ctx.doctor1Id, slotStart],
    );

    expect(parseInt(countInDb[0].count, 10)).toBe(1);
  });
});

