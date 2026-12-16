import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import {
  createTestApp,
  queryAsSuperAdmin,
  TestContext,
} from './helpers/test-setup';

describe('C-FAZA: SUPER_ADMIN boshqaruv paneli va majburiy parol almashtirish (e2e)', () => {
  let ctx: TestContext;
  let createdHospitalId: string | null = null;
  let createdAdminUserId: string | null = null;
  let createdSpecialtyId: string | null = null;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    if (createdAdminUserId) {
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM users WHERE id = $1`, [
        createdAdminUserId,
      ]);
    }
    if (createdHospitalId) {
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM hospital_specialties WHERE hospital_id = $1`, [
        createdHospitalId,
      ]);
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM hospitals WHERE id = $1`, [
        createdHospitalId,
      ]);
    }
    if (createdSpecialtyId) {
      await queryAsSuperAdmin(ctx.dataSource, `DELETE FROM specialties WHERE id = $1`, [
        createdSpecialtyId,
      ]);
    }
    await ctx.app.close();
  });

  it('1. SUPER_ADMIN dashboard va klinikalar ro\'yxatini ko\'radi; oddiy admin va bemor 403 oladi', async () => {
    const dash = await request(ctx.app.getHttpServer())
      .get('/api/v1/super-admin/dashboard')
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .expect(200);

    expect(dash.body.clinics.total).toBeGreaterThanOrEqual(2);
    expect(dash.body.clinics.ACTIVE).toBeGreaterThanOrEqual(1);
    expect(typeof dash.body.patientsCount).toBe('number');

    // HOSPITAL_ADMIN kirishga urinsa -> 403
    await request(ctx.app.getHttpServer())
      .get('/api/v1/super-admin/dashboard')
      .set('Authorization', `Bearer ${ctx.tokens.admin}`)
      .expect(403);

    // PATIENT kirishga urinsa -> 403
    await request(ctx.app.getHttpServer())
      .get('/api/v1/super-admin/hospitals')
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .expect(403);
  });

  it('2. SUPER_ADMIN JOYIDA klinika qo\'shadi, bir martalik parol oladi va yangi admin parolini majburiy almashtiradi', async () => {
    const uniqueSuffix = Date.now().toString().slice(-6);
    const adminPhone = `+998931${uniqueSuffix}`;
    const clinicStir = `309${uniqueSuffix}`;

    const createRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/super-admin/hospitals')
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({
        name: `Test Stomatologiya ${uniqueSuffix}`,
        phone: '+998622249988',
        stir: clinicStir,
        address: 'Urganch sh., Al-Xorazmiy 10',
        region: 'Xorazm viloyati',
        district: 'Urganch shahri',
        latitude: 41.5512,
        longitude: 60.6311,
        is24Hours: false,
        workingHours: {
          MONDAY: { open: '08:00', close: '18:00', closed: false },
          SUNDAY: { open: '09:00', close: '14:00', closed: true },
        },
        specialtyIds: ['b0000000-0000-4000-8000-000000000006'],
        adminFirstName: 'Dilshod',
        adminLastName: 'Karimov',
        adminPhone,
      })
      .expect(201);

    createdHospitalId = createRes.body.hospital.id;
    createdAdminUserId = createRes.body.admin.id;
    const tempPassword: string = createRes.body.temporaryPassword;

    expect(createRes.body.hospital.status).toBe('ACTIVE');
    expect(createRes.body.hospital.verificationMethod).toBe('JOYIDA');
    expect(createRes.body.hospital.createdBySuperAdmin).toBe(true);
    expect(createRes.body.admin.mustChangePassword).toBe(true);
    expect(typeof tempPassword).toBe('string');
    expect(tempPassword.length).toBeGreaterThanOrEqual(12);

    // Yangi klinika admini vaqtinchalik parol bilan kiradi
    const loginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: adminPhone, password: tempPassword })
      .expect(200);

    expect(loginRes.body.user.mustChangePassword).toBe(true);
    const newAdminToken = loginRes.body.accessToken;

    // Noto'g'ri joriy parol bilan almashtirish rad etiladi
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${newAdminToken}`)
      .send({ currentPassword: 'WrongPassword1!', newPassword: 'NewSecurePassword#2026' })
      .expect(400);

    // To'g'ri parol bilan almashtirish muvaffaqiyatli
    const changeRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${newAdminToken}`)
      .send({ currentPassword: tempPassword, newPassword: 'NewSecurePassword#2026' })
      .expect(200);

    expect(changeRes.body.user.mustChangePassword).toBe(false);

    // Eski vaqtinchalik parol endi ishlamaydi
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: adminPhone, password: tempPassword })
      .expect(401);

    // Yangi parol ishlaydi
    const loginNewRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: adminPhone, password: 'NewSecurePassword#2026' })
      .expect(200);
    expect(loginNewRes.body.user.mustChangePassword).toBe(false);
  });

  it('3. Holatni o\'zgartirish (REJECTED sababsiz 400, sabab bilan 200), tahrirlash va audit loglar', async () => {
    expect(createdHospitalId).toBeTruthy();

    // REJECTED sababsiz rad etiladi
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/super-admin/hospitals/${createdHospitalId}/status`)
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({ status: 'REJECTED' })
      .expect(400);

    // REJECTED sabab bilan qabul qilinadi
    const rejRes = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/super-admin/hospitals/${createdHospitalId}/status`)
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({ status: 'REJECTED', rejectionReason: 'Litsenziya hujjati noaniq' })
      .expect(200);
    expect(rejRes.body.status).toBe('REJECTED');
    expect(rejRes.body.isActive).toBe(false);
    expect(rejRes.body.rejectionReason).toBe('Litsenziya hujjati noaniq');

    // Qayta ACTIVE qilish va tahrirlash
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/super-admin/hospitals/${createdHospitalId}/status`)
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({ status: 'ACTIVE' })
      .expect(200);

    const editRes = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/super-admin/hospitals/${createdHospitalId}`)
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({ address: 'Urganch sh., Yangi manzil 25', is24Hours: true })
      .expect(200);
    expect(editRes.body.address).toBe('Urganch sh., Yangi manzil 25');
    expect(editRes.body.is24Hours).toBe(true);

    // Audit loglarda qayd etilganini tekshirish
    const logsRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/super-admin/audit-logs?limit=20')
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .expect(200);
    const actions = logsRes.body.map((l: any) => l.action);
    expect(actions).toContain('SUPER_ADMIN_CREATE_HOSPITAL');
    expect(actions).toContain('SUPER_ADMIN_CHANGE_HOSPITAL_STATUS');
    expect(actions).toContain('SUPER_ADMIN_UPDATE_HOSPITAL');
  });

  it('4. Global yo\'nalishlar katalogi CRUD (SUPER_ADMIN)', async () => {
    const uniqueName = `Endokrinologiya-${Date.now().toString().slice(-4)}`;
    const createSpec = await request(ctx.app.getHttpServer())
      .post('/api/v1/super-admin/specialties')
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({ nameUz: uniqueName, nameRu: 'Эндокринология тест' })
      .expect(201);

    createdSpecialtyId = createSpec.body.id;
    expect(createSpec.body.nameUz).toBe(uniqueName);

    const patchSpec = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/super-admin/specialties/${createdSpecialtyId}`)
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({ nameRu: 'Эндокринология обновлена' })
      .expect(200);
    expect(patchSpec.body.nameRu).toBe('Эндокринология обновлена');

    const delSpec = await request(ctx.app.getHttpServer())
      .delete(`/api/v1/super-admin/specialties/${createdSpecialtyId}`)
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .expect(200);
    expect(delSpec.body.deleted).toBe(true);
    createdSpecialtyId = null;
  });

  it('5. Super Admin login/parol bilan klinika ochadi -> Admin shifoxona nomi bilan kirib doktor qo\'shadi -> Super Admin klinikani o\'chiradi', async () => {
    const suffix = Date.now().toString().slice(-6);
    const clinicName = `Al-Xorazmiy Shifo ${suffix}`;
    const adminPhone = `+998951${suffix}`;
    const adminPass = 'ClinicAdminPass2026!';
    const doctorPhone = `+998952${suffix}`;
    const doctorPass = 'DoctorPass2026!';

    // 1. Super Admin shifoxona nomi login va o'zi bergan parol bilan klinika yaratadi
    const createRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/super-admin/hospitals')
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .send({
        name: clinicName,
        phone: '+998622250011',
        address: 'Urganch sh., Mustaqillik 5',
        latitude: 41.552,
        longitude: 60.632,
        specialtyIds: ['b0000000-0000-4000-8000-000000000006'],
        adminFirstName: 'Sherzod',
        adminLastName: 'Olloberganov',
        adminPhone,
        adminLogin: clinicName,
        adminPassword: adminPass,
      })
      .expect(201);

    const hospId = createRes.body.hospital.id;
    expect(createRes.body.admin.login).toBe(clinicName);
    expect(createRes.body.admin.mustChangePassword).toBe(false);

    // 2. Klinika admini shifoxona nomi (login) va parol bilan to'g'ridan-to'g'ri kiradi
    const adminLoginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: clinicName, password: adminPass })
      .expect(200);
    expect(adminLoginRes.body.user.role).toBe('HOSPITAL_ADMIN');
    expect(adminLoginRes.body.user.mustChangePassword).toBe(false);
    const clinicAdminToken = adminLoginRes.body.accessToken;

    // 3. Klinika admini doktor qo'shadi va parol o'rnatib beradi
    const docRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/admin/staff/doctor')
      .set('Authorization', `Bearer ${clinicAdminToken}`)
      .send({
        firstName: 'Aziz',
        lastName: 'Raximov',
        phone: doctorPhone,
        password: doctorPass,
        specialtyId: 'b0000000-0000-4000-8000-000000000006',
        roomNumber: '101',
      })
      .expect(201);
    expect(docRes.body.user.mustChangePassword).toBe(false);

    // 4. Doktor o'z telefoni va Admin bergan parol bilan darhol kabinetiga kiradi
    const docLoginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: doctorPhone, password: doctorPass })
      .expect(200);
    expect(docLoginRes.body.user.role).toBe('DOCTOR');
    expect(docLoginRes.body.user.mustChangePassword).toBe(false);

    // 5. Super Admin klinikani va uning xodimlarini to'liq o'chirib tashlaydi
    const delRes = await request(ctx.app.getHttpServer())
      .delete(`/api/v1/super-admin/hospitals/${hospId}`)
      .set('Authorization', `Bearer ${ctx.tokens.superAdmin}`)
      .expect(200);
    expect(delRes.body.deleted).toBe(true);

    // O'chirilgach klinika admini kira olmaydi
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: clinicName, password: adminPass })
      .expect(401);
  });
});
