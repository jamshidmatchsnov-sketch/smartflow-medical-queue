import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import * as fs from 'fs';
import * as path from 'path';
import {
  createTestApp,
  queryAsSuperAdmin,
  TestContext,
} from './helpers/test-setup';

describe('D-FAZA: Klinika Admini paneli (profil, istisno, xodimlar, RLS izolyatsiya) (e2e)', () => {
  let ctx: TestContext;
  const createdUserIds: string[] = [];
  const createdDoctorIds: string[] = [];
  const createdExceptionIds: string[] = [];
  const createdRecognitionIds: string[] = [];
  const createdWalkInPhones: string[] = [];
  const uploadedAvatarFilenames: string[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    for (const recId of createdRecognitionIds) {
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM staff_recognitions WHERE id = $1`, [recId]);
    }
    for (const phone of createdWalkInPhones) {
      await queryAsSuperAdmin(
        ctx.dataSource,
        `DELETE FROM queue_events WHERE ticket_id IN (SELECT qt.id FROM queue_tickets qt JOIN users u ON u.id = qt.patient_id WHERE u.phone = $1)`,
        [phone],
      );
      await queryAsSuperAdmin(
        ctx.dataSource,
        `DELETE FROM queue_tickets WHERE patient_id IN (SELECT id FROM users WHERE phone = $1)`,
        [phone],
      );
      await queryAsSuperAdmin(
        ctx.dataSource,
        `DELETE FROM appointments WHERE patient_id IN (SELECT id FROM users WHERE phone = $1)`,
        [phone],
      );
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM users WHERE phone = $1`, [phone]);
    }
    for (const excId of createdExceptionIds) {
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM hospital_exceptions WHERE id = $1`, [excId]);
    }
    for (const docId of createdDoctorIds) {
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM doctor_schedule_templates WHERE doctor_id = $1`, [docId]);
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM doctors WHERE id = $1`, [docId]);
    }
    for (const uId of createdUserIds) {
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM users WHERE id = $1`, [uId]);
    }
    for (const filename of uploadedAvatarFilenames) {
      const fullPath = path.join(process.cwd(), 'storage', 'avatars', filename);
      try {
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      } catch {
        // ignore
      }
    }
    await queryAsSuperAdmin(
      ctx.dataSource,
      `UPDATE users SET avatar_url = NULL WHERE id = (SELECT user_id FROM doctors WHERE id = $1)`,
      [ctx.doctor1Id],
    );
    // Restore hospital1 original status just in case
    await queryAsSuperAdmin(
      ctx.dataSource,
      `UPDATE hospitals SET status = 'ACTIVE', is_active = true WHERE id = $1`,
      [ctx.hospital2Id],
    );
    await ctx.app.close();
  });

  it('1. Klinika admini o\'z klinikasi profili, koordinatasi, ish vaqti va yo\'nalishlarini yangilaydi', async () => {
    const patchRes = await request(ctx.app.getHttpServer())
      .patch('/api/v1/hospital')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .send({
        descriptionUz: 'Zamonaviy diagnostika va davolash markazi',
        descriptionRu: 'Современный центр диагностики и лечения',
        latitude: 41.5534,
        longitude: 60.6317,
        specialtyIds: [
          'b0000000-0000-4000-8000-000000000001',
          'b0000000-0000-4000-8000-000000000006',
        ],
      })
      .expect(200);

    expect(patchRes.body.id).toBe(ctx.hospital1Id);
    expect(patchRes.body.descriptionUz).toBe('Zamonaviy diagnostika va davolash markazi');

    const getRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/admin/hospital')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .expect(200);

    expect(getRes.body.id).toBe(ctx.hospital1Id);
    expect(getRes.body.specialtyIds).toContain('b0000000-0000-4000-8000-000000000006');
  });

  it('2. Klinika bayram / istisno kunlari CRUD va boshqa klinika admini uchun RLS blok', async () => {
    const excRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/admin/hospital/exceptions')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .send({
        exceptionDate: '2026-03-21',
        isClosed: true,
        reason: 'Navro\'z bayrami',
      })
      .expect(201);

    createdExceptionIds.push(excRes.body.id);
    expect(excRes.body.hospitalId).toBe(ctx.hospital1Id);

    // 2-klinika admini 1-klinika istisnosini o'chira olmaydi (RLS -> 404 yoki 403)
    const crossDel = await request(ctx.app.getHttpServer())
      .delete(`/api/v1/admin/hospital/exceptions/${excRes.body.id}`)
      .set('Authorization', `Bearer ${ctx.tokens.admin2}`);
    expect([403, 404]).toContain(crossDel.status);

    // 1-klinika admini o'chira oladi
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/admin/hospital/exceptions/${excRes.body.id}`)
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .expect(200);
    createdExceptionIds.pop();
  });

  it('3. Klinika admini shifokor va registrator qo\'shadi (vaqtinchalik parol), boshqa klinika ko\'rmaydi', async () => {
    const suffix = Date.now().toString().slice(-6);
    const docPhone = `+998941${suffix}`;
    const regPhone = `+998942${suffix}`;

    const docRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/admin/staff/doctor')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .send({
        firstName: 'Bobur',
        lastName: 'Saidov',
        phone: docPhone,
        specialtyId: 'b0000000-0000-4000-8000-000000000006',
        roomNumber: '305',
        experienceYears: 6,
        workDays: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
        startTime: '09:00',
        endTime: '17:00',
        slotDurationMinutes: 20,
      })
      .expect(201);

    createdUserIds.push(docRes.body.user.id);
    createdDoctorIds.push(docRes.body.doctor.id);
    expect(docRes.body.user.hospitalId).toBe(ctx.hospital1Id);
    expect(docRes.body.user.mustChangePassword).toBe(true);
    expect(docRes.body.temporaryPassword.length).toBeGreaterThanOrEqual(12);

    // Yangi shifokor vaqtinchalik parol bilan kira oladi
    const docLogin = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: docPhone, password: docRes.body.temporaryPassword })
      .expect(200);
    expect(docLogin.body.user.mustChangePassword).toBe(true);

    // Registrator qo'shish
    const regRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/admin/staff/registrar')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .send({
        firstName: 'Malika',
        lastName: 'Yusupova',
        phone: regPhone,
      })
      .expect(201);

    createdUserIds.push(regRes.body.user.id);
    expect(regRes.body.user.role).toBe('REGISTRAR');
    expect(regRes.body.user.hospitalId).toBe(ctx.hospital1Id);

    // 1-klinika xodimlari ro'yxatida ikkovi ham bor
    const staff1 = await request(ctx.app.getHttpServer())
      .get('/api/v1/admin/staff')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .expect(200);
    expect(staff1.body.some((u: any) => u.id === docRes.body.user.id)).toBe(true);
    expect(staff1.body.some((u: any) => u.id === regRes.body.user.id)).toBe(true);

    // 2-klinika admini 1-klinika xodimlarini ko'rmaydi va holatini o'zgartira olmaydi (RLS)
    const staff2 = await request(ctx.app.getHttpServer())
      .get('/api/v1/admin/staff')
      .set('Authorization', `Bearer ${ctx.tokens.admin2}`)
      .expect(200);
    expect(staff2.body.some((u: any) => u.id === docRes.body.user.id)).toBe(false);

    const crossStatus = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/admin/staff/${docRes.body.user.id}/status`)
      .set('Authorization', `Bearer ${ctx.tokens.admin2}`)
      .send({ status: 'INACTIVE' });
    expect([403, 404]).toContain(crossStatus.status);
  });

  it('4. SUSPENDED va PENDING klinikalar bemorlarga (/hospitals/nearby va /doctors) ko\'rinmaydi', async () => {
    // Hospital 2 ni vaqtincha SUSPENDED qilamiz
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/super-admin/hospitals/${ctx.hospital2Id}/status`)
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({ status: 'SUSPENDED' })
      .expect(200);

    const nearby = await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 41.3111, lng: 69.2797, radiusKm: 100 })
      .expect(200);
    expect(nearby.body.data.some((h: any) => h.id === ctx.hospital2Id)).toBe(false);
    expect(nearby.body.data.some((h: any) => h.id === ctx.pendingHospitalId)).toBe(false);

    const docs = await request(ctx.app.getHttpServer())
      .get('/api/v1/doctors')
      .query({ hospitalId: ctx.hospital2Id })
      .expect(200);
    expect(docs.body.data.length).toBe(0);

    // Qayta ACTIVE qilib qo'yamiz
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/super-admin/hospitals/${ctx.hospital2Id}/status`)
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
  });

  it('5. Shifokor o\'z profilini tahrirlay oladi, lekin parolini o\'zgartira olmaydi (403)', async () => {
    const getProf = await request(ctx.app.getHttpServer())
      .get('/api/v1/doctors/me/profile')
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(200);
    expect(getProf.body.id).toBe(ctx.doctor1Id);

    const patchProf = await request(ctx.app.getHttpServer())
      .patch('/api/v1/doctors/me/profile')
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .send({
        roomNumber: '101A',
        experienceYears: 13,
        bioUz: 'Yangilangan kardiolog biografiyasi',
      })
      .expect(200);
    expect(patchProf.body.roomNumber).toBe('101A');
    expect(patchProf.body.experienceYears).toBe(13);
    expect(patchProf.body.bioUz).toBe('Yangilangan kardiolog biografiyasi');

    // Shifokor o'z parolini o'zgartirishga urinsa -> 403 Forbidden
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .send({
        currentPassword: process.env.SEED_STAFF_PASSWORD || 'TestStaff123!',
        newPassword: 'DoctorCannotChange99!',
      })
      .expect(403);
  });

  it('6. Klinika admini DIRECTOR (Monitoring) qo\'shadi, direktor o\'z klinikasi tahlilini ko\'radi va shifokorni taqdirlaydi (RLS)', async () => {
    const suffix = Date.now().toString().slice(-6);
    const dirPhone = `+998943${suffix}`;
    const dirPass = 'DirectorPass2026!';

    const createDir = await request(ctx.app.getHttpServer())
      .post('/api/v1/admin/staff/director')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .send({
        firstName: 'Otabek',
        lastName: 'Rahimov',
        phone: dirPhone,
        password: dirPass,
      })
      .expect(201);

    createdUserIds.push(createDir.body.user.id);
    expect(createDir.body.user.role).toBe('DIRECTOR');
    expect(createDir.body.user.mustChangePassword).toBe(false);

    // Direktor parol bilan kiradi
    const loginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: dirPhone, password: dirPass })
      .expect(200);
    const dirToken = loginRes.body.accessToken;

    // Direktor o'z klinikasi monitoringini ko'radi (boshqa klinika shifokorlari yo'q — RLS!)
    const monRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/admin/monitoring')
      .query({ days: 30 })
      .set('Authorization', `Bearer ${dirToken}`)
      .expect(200);

    expect(monRes.body.hospital.id).toBe(ctx.hospital1Id);
    expect(Array.isArray(monRes.body.departments)).toBe(true);
    expect(Array.isArray(monRes.body.doctorPerformance)).toBe(true);
    expect(
      monRes.body.doctorPerformance.some((d: any) => d.doctorId === ctx.doctorClinic2Id),
    ).toBe(false);

    // Direktor shifokorni taqdirlaydi
    const doc1Perf = monRes.body.doctorPerformance.find((d: any) => d.doctorId === ctx.doctor1Id);
    expect(doc1Perf).toBeDefined();

    const awardRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/admin/monitoring/recognitions')
      .set('Authorization', `Bearer ${dirToken}`)
      .send({
        staffUserId: doc1Perf.userId,
        badgeType: 'EMPLOYEE_OF_MONTH',
        title: 'Oyning eng faol shifokori',
        note: 'Bemorlarga sifatli va tezkor xizmat uchun',
      })
      .expect(201);
    createdRecognitionIds.push(awardRes.body.id);

    // Shifokor o'z profilida taqdirlashni ko'radi
    const myAwards = await request(ctx.app.getHttpServer())
      .get('/api/v1/admin/monitoring/my-recognitions')
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(200);
    expect(myAwards.body.some((r: any) => r.id === awardRes.body.id)).toBe(true);

    // Direktor xodim qo'sha olmaydi va o'z parolini almashtira olmaydi (403)
    await request(ctx.app.getHttpServer())
      .post('/api/v1/admin/staff/registrar')
      .set('Authorization', `Bearer ${dirToken}`)
      .send({ firstName: 'Test', lastName: 'Deny', phone: `+998944${suffix}` })
      .expect(403);

    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${dirToken}`)
      .send({ currentPassword: dirPass, newPassword: 'NewDirectorPass99!' })
      .expect(403);
  });

  it('7. Qabulxona (REGISTRAR) kelgan bemorni ro\'yxatga olib to\'lov qabul qiladi va qog\'oz navbat chekini chiqaradi', async () => {
    const suffix = Date.now().toString().slice(-6);
    const walkInPhone = `+998945${suffix}`;
    createdWalkInPhones.push(walkInPhone);

    const walkInRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/queues/reception/walk-in')
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .send({
        firstName: 'Sardor',
        lastName: 'Qodirov',
        phone: walkInPhone,
        doctorId: ctx.doctor1Id,
        paymentMethod: 'CASH',
        paymentAmount: 85000,
        notes: 'Qabulxona orqali jonli navbat',
      })
      .expect(201);

    expect(walkInRes.body.receipt).toBeDefined();
    expect(walkInRes.body.receipt.position).toBeGreaterThanOrEqual(1);
    expect(walkInRes.body.receipt.paymentStatus).toBe('PAID');
    expect(walkInRes.body.receipt.paymentAmount).toBe(85000);
    expect(walkInRes.body.receipt.patientFullName).toBe('Sardor Qodirov');

    // Bugungi qabulxona cheklari ro'yxatida chiqadi
    const todayList = await request(ctx.app.getHttpServer())
      .get('/api/v1/queues/reception/today')
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .expect(200);
    expect(
      todayList.body.some((tk: any) => tk.ticketId === walkInRes.body.receipt.ticketId),
    ).toBe(true);

    // Monitoring tushumida ham 85 000 so'm naqd tushum aks etadi
    const monAfter = await request(ctx.app.getHttpServer())
      .get('/api/v1/admin/monitoring')
      .query({ days: 1 })
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .expect(200);
    expect(monAfter.body.summary.totalRevenue).toBeGreaterThanOrEqual(85000);
    expect(monAfter.body.summary.cashRevenue).toBeGreaterThanOrEqual(85000);
  });

  it('8. Shifokor profil rasmini yuklaydi (magic-byte tekshiruv bilan) va bemor uni GET /doctors da ko\'radi', async () => {
    // 1x1 haqiqiy PNG (89 50 4E 47 0D 0A 1A 0A ...)
    const validPngBase64 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    // Soxta fayl (PNG/JPG/WebP magic-byte yo'q) rad etiladi -> 400
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/me/avatar')
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .send({ imageBase64: Buffer.from('not-an-image-payload').toString('base64') })
      .expect(400);

    // Haqiqiy PNG yuklanadi -> 200
    const uploadRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/me/avatar')
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .send({ imageBase64: validPngBase64 })
      .expect(200);

    expect(uploadRes.body.avatarUrl).toMatch(/^\/api\/v1\/auth\/avatar\/[a-f0-9-]+\.png$/i);
    const filename = String(uploadRes.body.avatarUrl).split('/').pop()!;
    uploadedAvatarFilenames.push(filename);

    // Rasm endpointi 200 va image/png qaytaradi
    const imgRes = await request(ctx.app.getHttpServer())
      .get(uploadRes.body.avatarUrl)
      .expect(200);
    expect(imgRes.headers['content-type']).toContain('image/png');
    expect(imgRes.headers['x-content-type-options']).toBe('nosniff');

    // /auth/me ichida ham avatarUrl qaytadi
    const meRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(200);
    expect(meRes.body.avatarUrl).toBe(uploadRes.body.avatarUrl);

    // Bemorlar ko'radigan ommaviy GET /api/v1/doctors da shifokor rasmi ko'rinadi
    const docsRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/doctors')
      .query({ hospitalId: ctx.hospital1Id, limit: 50 })
      .expect(200);
    const foundDoc = docsRes.body.data.find((d: any) => d.id === ctx.doctor1Id);
    expect(foundDoc).toBeDefined();
    expect(foundDoc.user?.avatarUrl).toBe(uploadRes.body.avatarUrl);
  });
});

