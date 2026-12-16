import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as argon2 from 'argon2';
import { SnakeNamingStrategy } from './snake-naming.strategy';
import { Hospital, WorkingHoursMap } from '../modules/admin/hospital.entity';
import { HospitalSpecialty } from '../modules/admin/hospital-specialty.entity';
import { Service } from '../modules/admin/service.entity';
import { Specialty } from '../modules/doctors/specialty.entity';
import { User } from '../modules/users/user.entity';
import { Doctor } from '../modules/doctors/doctor.entity';
import { DoctorScheduleTemplate } from '../modules/doctors/doctor-schedule-template.entity';
import {
  UserRole,
  UserStatus,
  DayOfWeek,
  HospitalStatus,
  VerificationMethod,
} from '../common/enums';

dotenv.config({
  path: process.env.NODE_ENV === 'test' ? ['.env.test', '.env'] : ['.env'],
});

const STANDARD_HOURS: WorkingHoursMap = {
  MONDAY: { open: '08:30', close: '18:00' },
  TUESDAY: { open: '08:30', close: '18:00' },
  WEDNESDAY: { open: '08:30', close: '18:00' },
  THURSDAY: { open: '08:30', close: '18:00' },
  FRIDAY: { open: '08:30', close: '18:00' },
  SATURDAY: { open: '09:00', close: '15:00' },
  SUNDAY: { open: '00:00', close: '00:00', closed: true },
};

const EXTENDED_HOURS: WorkingHoursMap = {
  MONDAY: { open: '08:00', close: '20:00' },
  TUESDAY: { open: '08:00', close: '20:00' },
  WEDNESDAY: { open: '08:00', close: '20:00' },
  THURSDAY: { open: '08:00', close: '20:00' },
  FRIDAY: { open: '08:00', close: '20:00' },
  SATURDAY: { open: '09:00', close: '18:00' },
  SUNDAY: { open: '10:00', close: '16:00' },
};

const WEEKDAY_HOURS: WorkingHoursMap = {
  MONDAY: { open: '08:30', close: '17:30' },
  TUESDAY: { open: '08:30', close: '17:30' },
  WEDNESDAY: { open: '08:30', close: '17:30' },
  THURSDAY: { open: '08:30', close: '17:30' },
  FRIDAY: { open: '08:30', close: '17:30' },
  SATURDAY: { open: '00:00', close: '00:00', closed: true },
  SUNDAY: { open: '00:00', close: '00:00', closed: true },
};

const EARLY_CLOSED_HOURS: WorkingHoursMap = {
  MONDAY: { open: '06:00', close: '07:30' },
  TUESDAY: { open: '06:00', close: '07:30' },
  WEDNESDAY: { open: '06:00', close: '07:30' },
  THURSDAY: { open: '06:00', close: '07:30' },
  FRIDAY: { open: '06:00', close: '07:30' },
  SATURDAY: { open: '00:00', close: '00:00', closed: true },
  SUNDAY: { open: '00:00', close: '00:00', closed: true },
};

const HOURS_24_7: WorkingHoursMap = {
  MONDAY: { open: '00:00', close: '23:59' },
  TUESDAY: { open: '00:00', close: '23:59' },
  WEDNESDAY: { open: '00:00', close: '23:59' },
  THURSDAY: { open: '00:00', close: '23:59' },
  FRIDAY: { open: '00:00', close: '23:59' },
  SATURDAY: { open: '00:00', close: '23:59' },
  SUNDAY: { open: '00:00', close: '23:59' },
};

export async function runSeed(dataSource: DataSource) {
  console.log('🌱 SmartFlow Seed (Ko\'p klinikali M1+S1): Boshlanmoqda...');

  const superAdminPhone = process.env.SUPER_ADMIN_PHONE?.trim();
  const superAdminPass = process.env.SUPER_ADMIN_PASSWORD;
  const staffPass = process.env.SEED_STAFF_PASSWORD;

  if (!superAdminPhone) {
    throw new Error('SUPER_ADMIN_PHONE .env faylida ko\'rsatilishi shart');
  }
  if (!superAdminPass || superAdminPass.length < 12) {
    throw new Error(
      'SUPER_ADMIN_PASSWORD .env faylida ko\'rsatilishi va kamida 12 belgidan iborat bo\'lishi shart',
    );
  }
  if (!staffPass || staffPass.length < 8) {
    throw new Error(
      'SEED_STAFF_PASSWORD .env faylida ko\'rsatilishi va kamida 8 belgidan iborat bo\'lishi shart',
    );
  }

  const superAdminHash = await argon2.hash(superAdminPass, { type: argon2.argon2id });
  const defaultPasswordHash = await argon2.hash(staffPass, { type: argon2.argon2id });

  // RLS ostida ham ishlashi uchun bitta tranzaksiyada SUPER_ADMIN konteksti bilan bajariladi
  await dataSource.transaction(async (em) => {
    await em.query(
      `SELECT set_config('app.current_user_id', '', true),
              set_config('app.current_role', 'SUPER_ADMIN', true),
              set_config('app.current_hospital_id', '', true)`,
    );

    const hospitalRepo = em.getRepository(Hospital);
    const hospitalSpecRepo = em.getRepository(HospitalSpecialty);
    const specialtyRepo = em.getRepository(Specialty);
    const serviceRepo = em.getRepository(Service);
    const userRepo = em.getRepository(User);
    const doctorRepo = em.getRepository(Doctor);
    const scheduleRepo = em.getRepository(DoctorScheduleTemplate);

    // 1. Platforma egasi (SUPER_ADMIN) — butun platformada BITTA
    const existingSuperAdmin = await userRepo.findOne({
      where: { role: UserRole.SUPER_ADMIN },
    });
    if (!existingSuperAdmin) {
      const userWithPhone = await userRepo.findOne({
        where: { phone: superAdminPhone },
      });
      if (userWithPhone) {
        await userRepo.update(userWithPhone.id, {
          role: UserRole.SUPER_ADMIN,
          status: UserStatus.ACTIVE,
          hospitalId: null as unknown as string,
          passwordHash: superAdminHash,
          mustChangePassword: false,
        });
        console.log('  ✅ Mavjud foydalanuvchi SUPER_ADMIN ga yangilandi');
      } else {
        await userRepo.save(
          userRepo.create({
            id: 'c0000000-0000-4000-8000-000000000099',
            phone: superAdminPhone,
            fullName: 'Platforma Super Admini',
            role: UserRole.SUPER_ADMIN,
            status: UserStatus.ACTIVE,
            passwordHash: superAdminHash,
            mustChangePassword: false,
          }),
        );
        console.log('  ✅ SUPER_ADMIN yaratildi');
      }
    }

    // 2. Klinikalar: 6 ta ACTIVE (3 tasi Urganch atrofida turli masofada, 1 Xiva 24/7, 2 Toshkent, 1 yopiq demo jadval) + 1 ta PENDING
    const hospitalsData = [
      {
        id: 'a0000000-0000-4000-8000-000000000001',
        name: 'SmartFlow Markaziy Klinikasi',
        stir: '301111111',
        status: HospitalStatus.ACTIVE,
        verificationMethod: VerificationMethod.JOYIDA,
        createdBySuperAdmin: true,
        address: 'Xorazm viloyati, Urganch sh., Al-Xorazmiy ko\'chasi 110',
        phone: '+998 77 820 11 08',
        email: 'info@smartflow.uz',
        descriptionUz: 'Zamonaviy ko\'p tarmoqli diagnostika va davolash markazi.',
        descriptionRu: 'Современный многопрофильный центр диагностики и лечения.',
        latitude: 41.5534,
        longitude: 60.6317,
        region: 'Xorazm viloyati',
        district: 'Urganch shahri',
        timezone: 'Asia/Tashkent',
        workingHours: STANDARD_HOURS,
        is24Hours: false,
        isActive: true,
      },
      {
        id: 'a0000000-0000-4000-8000-000000000002',
        name: 'Shifo Plus Klinikasi',
        stir: '302222222',
        status: HospitalStatus.ACTIVE,
        verificationMethod: VerificationMethod.HUJJAT,
        createdBySuperAdmin: false,
        address: 'Toshkent sh., Yunusobod tumani, Amir Temur shoh ko\'chasi 108',
        phone: '+998 71 200 22 33',
        email: 'contact@shifoplus.uz',
        descriptionUz: 'Stomatologiya va oilaviy tibbiyot klinikasi.',
        descriptionRu: 'Клиника стоматологии и семейной медицины.',
        latitude: 41.3455,
        longitude: 69.2845,
        region: 'Toshkent shahri',
        district: 'Yunusobod tumani',
        timezone: 'Asia/Tashkent',
        workingHours: EXTENDED_HOURS,
        is24Hours: false,
        isActive: true,
      },
      {
        id: 'a0000000-0000-4000-8000-000000000004',
        name: 'Xiva Shifo 24/7 Markazi',
        stir: '304444444',
        status: HospitalStatus.ACTIVE,
        verificationMethod: VerificationMethod.JOYIDA,
        createdBySuperAdmin: true,
        address: 'Xorazm viloyati, Xiva sh., Amir Temur ko\'chasi 42',
        phone: '+998 62 375 10 24',
        email: '24@xivashifo.uz',
        descriptionUz: '24 soat uzluksiz ishlaydigan tez yordam va poliklinika markazi.',
        descriptionRu: 'Круглосуточная клиника и центр неотложной помощи.',
        latitude: 41.3783,
        longitude: 60.3639,
        region: 'Xorazm viloyati',
        district: 'Xiva shahri',
        timezone: 'Asia/Tashkent',
        workingHours: HOURS_24_7,
        is24Hours: true,
        isActive: true,
      },
      {
        id: 'a0000000-0000-4000-8000-000000000005',
        name: 'Ibn Sino Diagnostika Urganch',
        stir: '305555555',
        status: HospitalStatus.ACTIVE,
        verificationMethod: VerificationMethod.TELEFON,
        createdBySuperAdmin: false,
        address: 'Xorazm viloyati, Urganch sh., Pahlavon Mahmud ko\'chasi 27',
        phone: '+998 62 224 55 77',
        email: 'info@ibnsino-urganch.uz',
        descriptionUz: 'Stomatologiya, nevrologiya va ko\'z kasalliklari klinikasi.',
        descriptionRu: 'Клиника стоматологии, неврологии и офтальмологии.',
        latitude: 41.5612,
        longitude: 60.6085,
        region: 'Xorazm viloyati',
        district: 'Urganch shahri',
        timezone: 'Asia/Tashkent',
        workingHours: EXTENDED_HOURS,
        is24Hours: false,
        isActive: true,
      },
      {
        id: 'a0000000-0000-4000-8000-000000000006',
        name: 'MedLine Toshkent Klinikasi',
        stir: '306666666',
        status: HospitalStatus.ACTIVE,
        verificationMethod: VerificationMethod.HUJJAT,
        createdBySuperAdmin: false,
        address: 'Toshkent sh., Chilonzor tumani, Bunyodkor shoh ko\'chasi 14',
        phone: '+998 71 277 88 99',
        email: 'hello@medline.uz',
        descriptionUz: 'Kardiologiya va stomatologiya ixtisoslashgan markazi.',
        descriptionRu: 'Специализированный центр кардиологии и стоматологии.',
        latitude: 41.2858,
        longitude: 69.2036,
        region: 'Toshkent shahri',
        district: 'Chilonzor tumani',
        timezone: 'Asia/Tashkent',
        workingHours: WEEKDAY_HOURS,
        is24Hours: false,
        isActive: true,
      },
      {
        id: 'a0000000-0000-4000-8000-000000000007',
        name: 'Xorazm Dent & Kardio Markazi',
        stir: '307777777',
        status: HospitalStatus.ACTIVE,
        verificationMethod: VerificationMethod.JOYIDA,
        createdBySuperAdmin: true,
        address: 'Xorazm viloyati, Urganch tumani, Gurlan yo\'li 18',
        phone: '+998 62 228 33 44',
        email: 'info@xorazmdent.uz',
        descriptionUz: 'Stomatologiya va kardiologiya (erta tonggi qabul jadvali).',
        descriptionRu: 'Стоматология и кардиология (ранний утренний график приема).',
        latitude: 41.522,
        longitude: 60.592,
        region: 'Xorazm viloyati',
        district: 'Urganch tumani',
        timezone: 'Asia/Tashkent',
        workingHours: EARLY_CLOSED_HOURS,
        is24Hours: false,
        isActive: true,
      },
      {
        id: 'a0000000-0000-4000-8000-000000000003',
        name: 'Yangi Umid Klinikasi (Tekshiruvda)',
        stir: '303333333',
        status: HospitalStatus.PENDING,
        verificationMethod: VerificationMethod.HUJJAT,
        createdBySuperAdmin: false,
        address: 'Samarqand sh., Registon ko\'chasi 15',
        phone: '+998 66 233 44 55',
        email: 'pending@yangiumid.uz',
        latitude: 39.6542,
        longitude: 66.9597,
        region: 'Samarqand viloyati',
        district: 'Samarqand shahri',
        timezone: 'Asia/Tashkent',
        workingHours: STANDARD_HOURS,
        is24Hours: false,
        isActive: false,
      },
    ];

    for (const h of hospitalsData) {
      const existing = await hospitalRepo.findOne({ where: { id: h.id } });
      if (!existing) {
        await hospitalRepo.save(hospitalRepo.create(h));
      } else {
        await hospitalRepo.update(h.id, {
          name: h.name,
          stir: h.stir,
          status: h.status,
          verificationMethod: h.verificationMethod,
          address: h.address,
          phone: h.phone,
          latitude: h.latitude,
          longitude: h.longitude,
          region: h.region,
          district: h.district,
          timezone: h.timezone,
          workingHours: h.workingHours,
          is24Hours: h.is24Hours,
          isActive: h.isActive,
        });
      }
    }
    console.log('  ✅ 7 ta klinika yaratildi (6 ACTIVE, 1 PENDING)');

    // 3. Global Yo'nalishlar (Specialties)
    const specialtiesData = [
      { id: 'b0000000-0000-4000-8000-000000000001', nameUz: 'Kardiologiya', nameRu: 'Кардиология' },
      { id: 'b0000000-0000-4000-8000-000000000002', nameUz: 'Nevrologiya', nameRu: 'Неврология' },
      { id: 'b0000000-0000-4000-8000-000000000003', nameUz: 'Pediatriya', nameRu: 'Педиатрия' },
      { id: 'b0000000-0000-4000-8000-000000000004', nameUz: 'Terapiya', nameRu: 'Терапия' },
      { id: 'b0000000-0000-4000-8000-000000000005', nameUz: 'Oftalmologiya', nameRu: 'Офтальмология' },
      { id: 'b0000000-0000-4000-8000-000000000006', nameUz: 'Stomatologiya', nameRu: 'Стоматология' },
    ];

    for (const s of specialtiesData) {
      const exists = await specialtyRepo.findOne({ where: { id: s.id } });
      if (!exists) {
        await specialtyRepo.save(specialtyRepo.create({ ...s, isActive: true }));
      }
    }
    console.log('  ✅ 6 ta global yo\'nalish yaratildi');

    const hospitalSpecialtiesMap = [
      // Klinika 1 (Urganch)
      { hospitalId: 'a0000000-0000-4000-8000-000000000001', specialtyId: 'b0000000-0000-4000-8000-000000000001' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000001', specialtyId: 'b0000000-0000-4000-8000-000000000002' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000001', specialtyId: 'b0000000-0000-4000-8000-000000000003' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000001', specialtyId: 'b0000000-0000-4000-8000-000000000004' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000001', specialtyId: 'b0000000-0000-4000-8000-000000000005' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000001', specialtyId: 'b0000000-0000-4000-8000-000000000006' },
      // Klinika 2 (Toshkent)
      { hospitalId: 'a0000000-0000-4000-8000-000000000002', specialtyId: 'b0000000-0000-4000-8000-000000000006' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000002', specialtyId: 'b0000000-0000-4000-8000-000000000004' },
      // Klinika 4 (Xiva 24/7)
      { hospitalId: 'a0000000-0000-4000-8000-000000000004', specialtyId: 'b0000000-0000-4000-8000-000000000001' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000004', specialtyId: 'b0000000-0000-4000-8000-000000000003' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000004', specialtyId: 'b0000000-0000-4000-8000-000000000004' },
      // Klinika 5 (Urganch Ibn Sino)
      { hospitalId: 'a0000000-0000-4000-8000-000000000005', specialtyId: 'b0000000-0000-4000-8000-000000000001' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000005', specialtyId: 'b0000000-0000-4000-8000-000000000006' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000005', specialtyId: 'b0000000-0000-4000-8000-000000000002' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000005', specialtyId: 'b0000000-0000-4000-8000-000000000005' },
      // Klinika 6 (Toshkent MedLine)
      { hospitalId: 'a0000000-0000-4000-8000-000000000006', specialtyId: 'b0000000-0000-4000-8000-000000000001' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000006', specialtyId: 'b0000000-0000-4000-8000-000000000006' },
      // Klinika 7 (Urganch tumani Xorazm Dent & Kardio)
      { hospitalId: 'a0000000-0000-4000-8000-000000000007', specialtyId: 'b0000000-0000-4000-8000-000000000001' },
      { hospitalId: 'a0000000-0000-4000-8000-000000000007', specialtyId: 'b0000000-0000-4000-8000-000000000006' },
      // Klinika 3 (PENDING)
      { hospitalId: 'a0000000-0000-4000-8000-000000000003', specialtyId: 'b0000000-0000-4000-8000-000000000004' },
    ];
    for (const hs of hospitalSpecialtiesMap) {
      const exists = await hospitalSpecRepo.findOne({ where: hs });
      if (!exists) {
        await hospitalSpecRepo.save(hospitalSpecRepo.create(hs));
      }
    }

    // 4. Xizmatlar (Services)
    const servicesData = [
      { id: 'e0000000-0000-4000-8000-000000000001', hospitalId: 'a0000000-0000-4000-8000-000000000001', nameUz: 'Kardiolog ko\'rigi (EKG bilan)', nameRu: 'Прием кардиолога (с ЭКГ)', durationMinutes: 20, price: 150000 },
      { id: 'e0000000-0000-4000-8000-000000000002', hospitalId: 'a0000000-0000-4000-8000-000000000001', nameUz: 'Nevropatolog maslahati', nameRu: 'Консультация невропатолога', durationMinutes: 20, price: 140000 },
      { id: 'e0000000-0000-4000-8000-000000000003', hospitalId: 'a0000000-0000-4000-8000-000000000001', nameUz: 'Pediatrik to\'liq ko\'rik', nameRu: 'Полный педиатрический осмотр', durationMinutes: 20, price: 120000 },
      { id: 'e0000000-0000-4000-8000-000000000004', hospitalId: 'a0000000-0000-4000-8000-000000000001', nameUz: 'Umumiy terapevt qabuli', nameRu: 'Прием терапевта общего профиля', durationMinutes: 20, price: 100000 },
      { id: 'e0000000-0000-4000-8000-000000000005', hospitalId: 'a0000000-0000-4000-8000-000000000001', nameUz: 'Ko\'rish o\'tkirligini tekshirish', nameRu: 'Проверка остроты зрения', durationMinutes: 20, price: 80000 },
      { id: 'e0000000-0000-4000-8000-000000000006', hospitalId: 'a0000000-0000-4000-8000-000000000002', nameUz: 'Stomatolog ko\'rigi va konsultatsiya', nameRu: 'Осмотр и консультация стоматолога', durationMinutes: 30, price: 110000 },
      { id: 'e0000000-0000-4000-8000-000000000007', hospitalId: 'a0000000-0000-4000-8000-000000000004', nameUz: '24/7 Shoshilinch terapevt ko\'rigi', nameRu: 'Круглосуточный прием терапевта', durationMinutes: 20, price: 130000 },
      { id: 'e0000000-0000-4000-8000-000000000008', hospitalId: 'a0000000-0000-4000-8000-000000000005', nameUz: 'Tish davolash va tozalash', nameRu: 'Лечение и чистка зубов', durationMinutes: 30, price: 180000 },
      { id: 'e0000000-0000-4000-8000-000000000009', hospitalId: 'a0000000-0000-4000-8000-000000000006', nameUz: 'Kardiolog ExoKG ko\'rigi', nameRu: 'ЭхоКГ и прием кардиолога', durationMinutes: 30, price: 220000 },
      { id: 'e0000000-0000-4000-8000-000000000010', hospitalId: 'a0000000-0000-4000-8000-000000000007', nameUz: 'Stomatologik profilaktika va ko\'rik', nameRu: 'Стоматологическая профилактика и осмотр', durationMinutes: 25, price: 125000 },
    ];

    for (const s of servicesData) {
      const exists = await serviceRepo.findOne({ where: { id: s.id } });
      if (!exists) {
        await serviceRepo.save(serviceRepo.create({ ...s, isActive: true }));
      }
    }
    console.log('  ✅ 10 ta tibbiy xizmat yaratildi');

    // 5. Klinika Xodimlari (har klinikada aynan 1 ta HOSPITAL_ADMIN)
    const staffUsers = [
      { id: 'c0000000-0000-4000-8000-000000000001', phone: '+998778201108', fullName: 'Matchanov Jamshid', role: UserRole.HOSPITAL_ADMIN, hospitalId: 'a0000000-0000-4000-8000-000000000001' },
      { id: 'c0000000-0000-4000-8000-000000000002', phone: '+998900000002', fullName: 'Malika Registrator', role: UserRole.REGISTRAR, hospitalId: 'a0000000-0000-4000-8000-000000000001' },
      { id: 'c0000000-0000-4000-8000-000000000003', phone: '+998900000003', fullName: 'Sarvar Admin (Shifo Plus)', role: UserRole.HOSPITAL_ADMIN, hospitalId: 'a0000000-0000-4000-8000-000000000002' },
      { id: 'c0000000-0000-4000-8000-000000000004', phone: '+998900000004', fullName: 'Dilshoda Registrator (Shifo Plus)', role: UserRole.REGISTRAR, hospitalId: 'a0000000-0000-4000-8000-000000000002' },
      { id: 'c0000000-0000-4000-8000-000000000005', phone: '+998900000005', fullName: 'Kamol Admin (Yangi Umid)', role: UserRole.HOSPITAL_ADMIN, hospitalId: 'a0000000-0000-4000-8000-000000000003' },
      { id: 'c0000000-0000-4000-8000-000000000006', phone: '+998900000006', fullName: 'Oybek Admin (Xiva Shifo)', role: UserRole.HOSPITAL_ADMIN, hospitalId: 'a0000000-0000-4000-8000-000000000004' },
      { id: 'c0000000-0000-4000-8000-000000000007', phone: '+998900000007', fullName: 'Zarina Admin (Ibn Sino)', role: UserRole.HOSPITAL_ADMIN, hospitalId: 'a0000000-0000-4000-8000-000000000005' },
      { id: 'c0000000-0000-4000-8000-000000000008', phone: '+998900000008', fullName: 'Murod Admin (MedLine)', role: UserRole.HOSPITAL_ADMIN, hospitalId: 'a0000000-0000-4000-8000-000000000006' },
      { id: 'c0000000-0000-4000-8000-000000000009', phone: '+998900000009', fullName: 'Suhrob Admin (Xorazm Dent)', role: UserRole.HOSPITAL_ADMIN, hospitalId: 'a0000000-0000-4000-8000-000000000007' },
    ];

    for (const u of staffUsers) {
      const exists = await userRepo.findOne({ where: { id: u.id } });
      if (!exists) {
        await userRepo.save(
          userRepo.create({
            ...u,
            passwordHash: defaultPasswordHash,
            status: UserStatus.ACTIVE,
          }),
        );
      }
    }
    console.log('  ✅ Klinika adminlari va registratorlar yaratildi');

    // 6. Shifokorlar
    const doctorsData = [
      {
        userId: 'c0000000-0000-4000-8000-000000000011',
        doctorId: 'd0000000-0000-4000-8000-000000000001',
        hospitalId: 'a0000000-0000-4000-8000-000000000001',
        phone: '+998901111111',
        fullName: 'Dr. Alisher Vohidov',
        specialtyId: 'b0000000-0000-4000-8000-000000000001',
        roomNumber: '101',
        bioUz: 'Oliy toifali kardiolog, yurak-qon tomir kasalliklari mutaxassisi.',
        bioRu: 'Врач-кардиолог высшей категории, специалист по ССЗ.',
        experienceYears: 12,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000012',
        doctorId: 'd0000000-0000-4000-8000-000000000002',
        hospitalId: 'a0000000-0000-4000-8000-000000000001',
        phone: '+998902222222',
        fullName: 'Dr. Nigora Rustamova',
        specialtyId: 'b0000000-0000-4000-8000-000000000002',
        roomNumber: '102',
        bioUz: 'Nevrolog, bosh og\'riqlari va asab tizimi kasalliklari bo\'yicha ekspert.',
        bioRu: 'Невролог, эксперт по головным болям и нервной системе.',
        experienceYears: 9,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000013',
        doctorId: 'd0000000-0000-4000-8000-000000000003',
        hospitalId: 'a0000000-0000-4000-8000-000000000001',
        phone: '+998903333333',
        fullName: 'Dr. Jasur Karimov',
        specialtyId: 'b0000000-0000-4000-8000-000000000003',
        roomNumber: '103',
        bioUz: 'Pediatr, bolalar sog\'lig\'i va rivojlanishi nazoratchisi.',
        bioRu: 'Педиатр, наблюдение за развитием и здоровьем детей.',
        experienceYears: 7,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000014',
        doctorId: 'd0000000-0000-4000-8000-000000000004',
        hospitalId: 'a0000000-0000-4000-8000-000000000001',
        phone: '+998904444444',
        fullName: 'Dr. Dilnoza Umarova',
        specialtyId: 'b0000000-0000-4000-8000-000000000004',
        roomNumber: '104',
        bioUz: 'Umumiy amaliyot shifokori, ichki kasalliklar diagnostikasi.',
        bioRu: 'Врач общей практики, диагностика внутренних болезней.',
        experienceYears: 15,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000015',
        doctorId: 'd0000000-0000-4000-8000-000000000005',
        hospitalId: 'a0000000-0000-4000-8000-000000000001',
        phone: '+998905555555',
        fullName: 'Dr. Bobur Jalilov',
        specialtyId: 'b0000000-0000-4000-8000-000000000005',
        roomNumber: '105',
        bioUz: 'Oftalmolog, ko\'z bosimi va to\'r parda tekshiruvlari.',
        bioRu: 'Офтальмолог, проверка глазного давления и сетчатки.',
        experienceYears: 10,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000016',
        doctorId: 'd0000000-0000-4000-8000-000000000006',
        hospitalId: 'a0000000-0000-4000-8000-000000000002',
        phone: '+998906666666',
        fullName: 'Dr. Timur Xasanov',
        specialtyId: 'b0000000-0000-4000-8000-000000000006',
        roomNumber: '201',
        bioUz: 'Tish shifokori, terapevtik va ortopedik stomatologiya.',
        bioRu: 'Стоматолог-терапевт и ортопед.',
        experienceYears: 8,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000017',
        doctorId: 'd0000000-0000-4000-8000-000000000007',
        hospitalId: 'a0000000-0000-4000-8000-000000000003',
        phone: '+998907777777',
        fullName: 'Dr. Aziza Tursunova (Pending)',
        specialtyId: 'b0000000-0000-4000-8000-000000000004',
        roomNumber: '301',
        bioUz: 'Klinika tasdiqlanish jarayonida.',
        bioRu: 'Клиника в процессе верификации.',
        experienceYears: 6,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000018',
        doctorId: 'd0000000-0000-4000-8000-000000000008',
        hospitalId: 'a0000000-0000-4000-8000-000000000004',
        phone: '+998908881111',
        fullName: 'Dr. Behruz Matyakubov',
        specialtyId: 'b0000000-0000-4000-8000-000000000004',
        roomNumber: '401',
        bioUz: '24/7 navbatchi terapevt (Xiva).',
        bioRu: 'Дежурный терапевт 24/7 (Хива).',
        experienceYears: 11,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000019',
        doctorId: 'd0000000-0000-4000-8000-000000000009',
        hospitalId: 'a0000000-0000-4000-8000-000000000005',
        phone: '+998908882222',
        fullName: 'Dr. Madina Raximova',
        specialtyId: 'b0000000-0000-4000-8000-000000000006',
        roomNumber: '501',
        bioUz: 'Stomatolog-terapevt (Urganch).',
        bioRu: 'Стоматолог-терапевт (Ургенч).',
        experienceYears: 9,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000020',
        doctorId: 'd0000000-0000-4000-8000-000000000010',
        hospitalId: 'a0000000-0000-4000-8000-000000000006',
        phone: '+998908883333',
        fullName: 'Dr. Farrux Alimov',
        specialtyId: 'b0000000-0000-4000-8000-000000000001',
        roomNumber: '601',
        bioUz: 'Kardiolog-aritmolog (Toshkent).',
        bioRu: 'Кардиолог-аритмолог (Ташкент).',
        experienceYears: 14,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000021',
        doctorId: 'd0000000-0000-4000-8000-000000000011',
        hospitalId: 'a0000000-0000-4000-8000-000000000002',
        phone: '+998908884444',
        fullName: 'Dr. Sevara Nazarova',
        specialtyId: 'b0000000-0000-4000-8000-000000000004',
        roomNumber: '202',
        bioUz: 'Oilaviy terapevt (Shifo Plus Toshkent).',
        bioRu: 'Семейный терапевт (Shifo Plus Ташкент).',
        experienceYears: 7,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000022',
        doctorId: 'd0000000-0000-4000-8000-000000000012',
        hospitalId: 'a0000000-0000-4000-8000-000000000004',
        phone: '+998908885555',
        fullName: 'Dr. Sanjarbek Olloberganov',
        specialtyId: 'b0000000-0000-4000-8000-000000000001',
        roomNumber: '402',
        bioUz: 'Kardiolog (Xiva 24/7 markazi).',
        bioRu: 'Кардиолог (центр Хива 24/7).',
        experienceYears: 10,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000023',
        doctorId: 'd0000000-0000-4000-8000-000000000013',
        hospitalId: 'a0000000-0000-4000-8000-000000000005',
        phone: '+998908886666',
        fullName: 'Dr. Otabek Xudoyberganov',
        specialtyId: 'b0000000-0000-4000-8000-000000000001',
        roomNumber: '502',
        bioUz: 'Kardiolog (Ibn Sino Urganch).',
        bioRu: 'Кардиолог (Ибн Сино Ургенч).',
        experienceYears: 11,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000024',
        doctorId: 'd0000000-0000-4000-8000-000000000014',
        hospitalId: 'a0000000-0000-4000-8000-000000000006',
        phone: '+998908887777',
        fullName: 'Dr. Gulnoza Karimova',
        specialtyId: 'b0000000-0000-4000-8000-000000000006',
        roomNumber: '602',
        bioUz: 'Stomatolog-ortodont (MedLine Toshkent).',
        bioRu: 'Стоматолог-ортодонт (MedLine Ташкент).',
        experienceYears: 8,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000025',
        doctorId: 'd0000000-0000-4000-8000-000000000015',
        hospitalId: 'a0000000-0000-4000-8000-000000000007',
        phone: '+998908888881',
        fullName: 'Dr. Ulug\'bek Jumaniyozov',
        specialtyId: 'b0000000-0000-4000-8000-000000000006',
        roomNumber: '701',
        bioUz: 'Stomatolog-implantolog (Xorazm Dent).',
        bioRu: 'Стоматолог-имплантолог (Хорезм Дент).',
        experienceYears: 9,
      },
      {
        userId: 'c0000000-0000-4000-8000-000000000026',
        doctorId: 'd0000000-0000-4000-8000-000000000016',
        hospitalId: 'a0000000-0000-4000-8000-000000000007',
        phone: '+998908888882',
        fullName: 'Dr. Nargiza Matnazarova',
        specialtyId: 'b0000000-0000-4000-8000-000000000001',
        roomNumber: '702',
        bioUz: 'Kardiolog-terapevt (Xorazm Dent & Kardio).',
        bioRu: 'Кардиолог-терапевт (Хорезм Дент и Кардио).',
        experienceYears: 10,
      },
    ];

    const days = [
      DayOfWeek.MONDAY,
      DayOfWeek.TUESDAY,
      DayOfWeek.WEDNESDAY,
      DayOfWeek.THURSDAY,
      DayOfWeek.FRIDAY,
    ];

    for (const doc of doctorsData) {
      let u = await userRepo.findOne({ where: { phone: doc.phone } });
      if (!u) {
        u = await userRepo.save(
          userRepo.create({
            id: doc.userId,
            phone: doc.phone,
            fullName: doc.fullName,
            role: UserRole.DOCTOR,
            status: UserStatus.ACTIVE,
            hospitalId: doc.hospitalId,
            passwordHash: defaultPasswordHash,
          }),
        );
      }

      let d = await doctorRepo.findOne({ where: [{ id: doc.doctorId }, { userId: u.id }] });
      if (!d) {
        d = await doctorRepo.save(
          doctorRepo.create({
            id: doc.doctorId,
            userId: u.id,
            specialtyId: doc.specialtyId,
            hospitalId: doc.hospitalId,
            roomNumber: doc.roomNumber,
            bioUz: doc.bioUz,
            bioRu: doc.bioRu,
            experienceYears: doc.experienceYears,
            isActive: true,
          }),
        );

        for (const day of days) {
          await scheduleRepo.save(
            scheduleRepo.create({
              doctorId: d.id,
              hospitalId: doc.hospitalId,
              dayOfWeek: day,
              startTime: '09:00:00',
              endTime: '17:00:00',
              slotDurationMinutes: 20,
              isActive: true,
            }),
          );
        }
      }
    }
    console.log('  ✅ 16 ta shifokor va ularning jadvallari yaratildi');

    // 7. 20 ta sun'iy bemor
    const patientNames = [
      'Anvar Saidov', 'Barno Ismoilova', 'Rustam Ahmedov', 'Shahlo Zokirova', 'Otabek Rahimov',
      'Gulchehra Nazarova', 'Bekzod Aliyev', 'Munira Toshmatova', 'Sardor Yo\'ldoshev', 'Feruza Karimova',
      'Sanjar Mirzayev', 'Dilfuza Xolmatova', 'Jamshid Ergashev', 'Nilufar Mahmudova', 'Sherzod Qodirov',
      'Nodira Sobirova', 'Eldor Fayziyev', 'Lola Jumaniyozova', 'Akmal Abdullayev', 'Kamola Murodova',
    ];

    for (let i = 0; i < 20; i++) {
      const num = (i + 1).toString().padStart(2, '0');
      const phone = `+9989110000${num}`;
      const exists = await userRepo.findOne({ where: { phone } });
      if (!exists) {
        await userRepo.save(
          userRepo.create({
            id: `f0000000-0000-4000-8000-0000000000${num}`,
            phone,
            fullName: patientNames[i],
            role: UserRole.PATIENT,
            status: UserStatus.ACTIVE,
          }),
        );
      }
    }
    console.log('  ✅ 20 ta sun\'iy bemor yaratildi');
  });

  console.log('🎉 SmartFlow Seed muvaffaqiyatli yakunlandi!');
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  const ds = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_APP_USER || process.env.DB_USER,
    password: process.env.DB_APP_PASSWORD || process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'smartflow_db',
    entities: [__dirname + '/../**/*.entity{.ts,.js}'],
    synchronize: false,
    namingStrategy: new SnakeNamingStrategy(),
  });

  ds.initialize()
    .then(async (initializedDs) => {
      await runSeed(initializedDs);
      await initializedDs.destroy();
    })
    .catch((err) => {
      console.error('Seed xatosi:', err);
      process.exit(1);
    });
}
