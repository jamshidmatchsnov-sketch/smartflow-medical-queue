import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import {
  createTestApp,
  queryAsSuperAdmin,
  TestContext,
} from './helpers/test-setup';

describe('B-FAZA: Eng yaqin klinikalar qidiruvi va ochiq/yopiq holati (e2e)', () => {
  let ctx: TestContext;
  const stomatologiyaId = 'b0000000-0000-4000-8000-000000000006';
  const kardiologiyaId = 'b0000000-0000-4000-8000-000000000001';
  const xiva24Id = 'a0000000-0000-4000-8000-000000000004';

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await queryAsSuperAdmin(
      ctx.dataSource,
      `DELETE FROM hospital_exceptions WHERE hospital_id = $1`,
      [xiva24Id],
    );
    await ctx.app.close();
  });

  it('1. Masofa bo\'yicha tartiblaydi, faqat ACTIVE klinikalarni qaytaradi (PENDING yashirin)', async () => {
    // Urganch markazidan 100 km radiusda qidiruv
    const res = await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 41.5534, lng: 60.6317, radiusKm: 100 })
      .expect(200);

    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(3); // Urganch 1, Ibn Sino Urganch, Xiva 24/7

    // Masofa o'sish tartibida ekanligini tekshirish
    for (let i = 1; i < res.body.data.length; i++) {
      expect(res.body.data[i].distanceKm).toBeGreaterThanOrEqual(
        res.body.data[i - 1].distanceKm,
      );
    }

    // Birinchi klinika SmartFlow Markaziy (Urganch, 0 km)
    expect(res.body.data[0].id).toBe(ctx.hospital1Id);
    expect(res.body.data[0].distanceKm).toBe(0);
    expect(res.body.data[0].isVerified).toBe(true);

    // Samarqand (PENDING klinika) koordinatalarida qidirganda PENDING klinika ko'rinmasligi shart
    const pendingArea = await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 39.6542, lng: 66.9597, radiusKm: 50 })
      .expect(200);
    expect(
      pendingArea.body.data.some((h: any) => h.id === ctx.pendingHospitalId),
    ).toBe(false);
  });

  it('2. Yo\'nalish (specialtyId) bo\'yicha aniq filtrlaydi', async () => {
    const stomRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 41.5534, lng: 60.6317, specialtyId: stomatologiyaId, radiusKm: 1500 })
      .expect(200);

    expect(stomRes.body.data.length).toBeGreaterThanOrEqual(3);
    for (const h of stomRes.body.data) {
      expect(h.specialties.some((s: any) => s.id === stomatologiyaId)).toBe(true);
    }

    const kardioRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 41.5534, lng: 60.6317, specialtyId: kardiologiyaId, radiusKm: 1500 })
      .expect(200);
    expect(kardioRes.body.data.length).toBeGreaterThanOrEqual(3);
    for (const h of kardioRes.body.data) {
      expect(h.specialties.some((s: any) => s.id === kardiologiyaId)).toBe(true);
    }
  });

  it('3. 24 soatlik klinika va istisno kuni (ustunlik) to\'g\'ri ishlaydi', async () => {
    const openRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 41.3783, lng: 60.3639, radiusKm: 10 })
      .expect(200);
    const xiva = openRes.body.data.find((h: any) => h.id === xiva24Id);
    expect(xiva).toBeDefined();
    expect(xiva.isOpenNow).toBe(true);
    expect(xiva.statusType).toBe('OPEN_24_7');
    expect(xiva.statusLabelUz).toBe('24 soat ochiq');

    // Bugungi Toshkent sanasi uchun yopiq istisno qo'shamiz -> 24 soatdan ustun bo'lishi kerak!
    const tashkentNow = new Date(Date.now() + 5 * 60 * 60 * 1000);
    const todayYmd = tashkentNow.toISOString().slice(0, 10);
    await queryAsSuperAdmin(
      ctx.dataSource,
      `INSERT INTO hospital_exceptions (hospital_id, exception_date, is_closed, reason)
       VALUES ($1, $2, true, 'Bayram tanaffusi')
       ON CONFLICT (hospital_id, exception_date) DO UPDATE SET is_closed = true`,
      [xiva24Id, todayYmd],
    );

    const closedRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 41.3783, lng: 60.3639, radiusKm: 10 })
      .expect(200);
    const xivaClosed = closedRes.body.data.find((h: any) => h.id === xiva24Id);
    expect(xivaClosed).toBeDefined();
    expect(xivaClosed.isOpenNow).toBe(false);
    expect(xivaClosed.statusType).toBe('CLOSED');

    await queryAsSuperAdmin(
      ctx.dataSource,
      `DELETE FROM hospital_exceptions WHERE hospital_id = $1 AND exception_date = $2`,
      [xiva24Id, todayYmd],
    );
  });

  it('4. Noto\'g\'ri koordinatalar 400 qaytaradi va /hospitals/locations viloyat/tuman qaytaradi', async () => {
    await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 95, lng: 60 })
      .expect(400);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 41.5, lng: 185 })
      .expect(400);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/nearby')
      .query({ lat: 'not-a-num', lng: 60 })
      .expect(400);

    const locRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/hospitals/locations')
      .expect(200);
    expect(Array.isArray(locRes.body)).toBe(true);
    expect(locRes.body.length).toBeGreaterThanOrEqual(2);
    expect(locRes.body[0]).toHaveProperty('region');
    expect(locRes.body[0]).toHaveProperty('district');
    expect(locRes.body[0]).toHaveProperty('lat');
    expect(locRes.body[0]).toHaveProperty('lng');
  });
});

