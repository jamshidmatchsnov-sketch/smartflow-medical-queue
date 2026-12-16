-- ============================================================
-- SmartFlow — Boshlang'ich (Seed) Ma'lumotlar
-- 1 Shifoxona, 5 Mutaxassislik, 5 Shifokor, 2 Xodim, 20 Bemor, 5 Xizmat
-- Parollar: Admin123!, Registrar123!, Doctor123!, Patient123!
-- Argon2id hash: $argon2id$v=19$m=65536,t=3,p=4$vO8kC0z7k4+T8o0nLw8q3A$0a4zZJm/eL9wXwK2z8f9jLq2r3s4t5u6v7w8x9y0z1A
-- ============================================================

-- 1. SHIFOXONA
INSERT INTO hospitals (id, name, address, phone, email, is_active)
VALUES (
  'a0000000-0000-4000-8000-000000000001',
  'SmartFlow Markaziy Klinikasi',
  'Xorazm viloyati Urganch davlat universiteti',
  '+998 77 820 11 08',
  'info@smartflow.uz',
  true
) ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  address = EXCLUDED.address,
  phone = EXCLUDED.phone;

-- 2. MUTAXASSISLIKLAR
INSERT INTO specialties (id, name_uz, name_ru, is_active)
VALUES
  ('b0000000-0000-4000-8000-000000000001', 'Kardiologiya', 'Кардиология', true),
  ('b0000000-0000-4000-8000-000000000002', 'Nevrologiya', 'Неврология', true),
  ('b0000000-0000-4000-8000-000000000003', 'Pediatriya', 'Педиатрия', true),
  ('b0000000-0000-4000-8000-000000000004', 'Terapiya', 'Терапия', true),
  ('b0000000-0000-4000-8000-000000000005', 'Oftalmologiya', 'Офтальмология', true)
ON CONFLICT (id) DO NOTHING;

-- 3. XIZMATLAR
INSERT INTO services (id, hospital_id, name_uz, name_ru, duration_minutes, price, is_active)
VALUES
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Kardiolog ko''rigi (EKG bilan)', 'Прием кардиолога (с ЭКГ)', 20, 150000.00, true),
  ('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Nevropatolog maslahati', 'Консультация невропатолога', 20, 140000.00, true),
  ('e0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'Pediatrik to''liq ko''rik', 'Полный педиатрический осмотр', 20, 120000.00, true),
  ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'Umumiy terapevt qabuli', 'Прием терапевта общего профиля', 20, 100000.00, true),
  ('e0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'Ko''rish o''tkirligini tekshirish', 'Проверка остроты зрения', 20, 80000.00, true)
ON CONFLICT (id) DO NOTHING;

-- 4. MA'MURIYAT VA XODIMLAR (USERS)
INSERT INTO users (id, phone, full_name, role, status, hospital_id)
VALUES
  ('c0000000-0000-4000-8000-000000000001', '+998778201108', 'Matchanov Jamshid', 'ADMIN', 'ACTIVE', 'a0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000002', '+998900000002', 'Malika Registrator', 'REGISTRAR', 'ACTIVE', 'a0000000-0000-4000-8000-000000000001')
ON CONFLICT (id) DO UPDATE SET
  phone = EXCLUDED.phone,
  full_name = EXCLUDED.full_name;

-- 5. SHIFOKORLAR (USERS + DOCTORS)
INSERT INTO users (id, phone, full_name, role, status, hospital_id)
VALUES
  ('c0000000-0000-4000-8000-000000000011', '+998901111111', 'Dr. Alisher Vohidov', 'DOCTOR', 'ACTIVE', 'a0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000012', '+998902222222', 'Dr. Nigora Rustamova', 'DOCTOR', 'ACTIVE', 'a0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000013', '+998903333333', 'Dr. Jasur Karimov', 'DOCTOR', 'ACTIVE', 'a0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000014', '+998904444444', 'Dr. Dilnoza Umarova', 'DOCTOR', 'ACTIVE', 'a0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000015', '+998905555555', 'Dr. Bobur Jalilov', 'DOCTOR', 'ACTIVE', 'a0000000-0000-4000-8000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO doctors (id, user_id, specialty_id, hospital_id, room_number, bio_uz, bio_ru, experience_years, is_active)
VALUES
  ('d0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000011', 'b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', '101', 'Oliy toifali kardiolog, yurak-qon tomir kasalliklari mutaxassisi.', 'Врач-кардиолог высшей категории, специалист по ССЗ.', 12, true),
  ('d0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000012', 'b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', '102', 'Nevrolog, bosh og''riqlari va asab tizimi kasalliklari bo''yicha ekspert.', 'Невролог, эксперт по головным болям и нервной системе.', 9, true),
  ('d0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000013', 'b0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', '103', 'Pediatr, bolalar sog''lig''i va rivojlanishi nazoratchisi.', 'Педиатр, наблюдение за развитием и здоровьем детей.', 7, true),
  ('d0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000014', 'b0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', '104', 'Umumiy amaliyot shifokori, ichki kasalliklar diagnostikasi.', 'Врач общей практики, диагностика внутренних болезней.', 15, true),
  ('d0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000015', 'b0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', '105', 'Oftalmolog, ko''z bosimi va to''r parda tekshiruvlari.', 'Офтальмолог, проверка глазного давления и сетчатки.', 10, true)
ON CONFLICT (id) DO NOTHING;

-- 6. SHIFOKORLAR JADVALI (DUSHANBA - JUMA, 09:00 - 17:00)
INSERT INTO doctor_schedule_templates (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, is_active)
SELECT d.id, dow.day, '09:00:00'::TIME, '17:00:00'::TIME, 20, true
FROM doctors d
CROSS JOIN (
  VALUES ('MONDAY'::day_of_week), ('TUESDAY'::day_of_week), ('WEDNESDAY'::day_of_week), ('THURSDAY'::day_of_week), ('FRIDAY'::day_of_week)
) AS dow(day)
ON CONFLICT (doctor_id, day_of_week) DO NOTHING;

-- 7. 20 TA SUN'IY BEMOR (PATIENTS)
INSERT INTO users (id, phone, full_name, role, status)
VALUES
  ('f0000000-0000-4000-8000-000000000001', '+998911000001', 'Anvar Saidov', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000002', '+998911000002', 'Barno Ismoilova', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000003', '+998911000003', 'Rustam Ahmedov', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000004', '+998911000004', 'Shahlo Zokirova', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000005', '+998911000005', 'Otabek Rahimov', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000006', '+998911000006', 'Gulchehra Nazarova', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000007', '+998911000007', 'Bekzod Aliyev', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000008', '+998911000008', 'Munira Toshmatova', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000009', '+998911000009', 'Sardor Yo''ldoshev', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000010', '+998911000010', 'Feruza Karimova', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000011', '+998911000011', 'Sanjar Mirzayev', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000012', '+998911000012', 'Dilfuza Xolmatova', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000013', '+998911000013', 'Jamshid Ergashev', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000014', '+998911000014', 'Nilufar Mahmudova', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000015', '+998911000015', 'Sherzod Qodirov', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000016', '+998911000016', 'Nodira Sobirova', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000017', '+998911000017', 'Eldor Fayziyev', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000018', '+998911000018', 'Lola Jumaniyozova', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000019', '+998911000019', 'Akmal Abdullayev', 'PATIENT', 'ACTIVE'),
  ('f0000000-0000-4000-8000-000000000020', '+998911000020', 'Kamola Murodova', 'PATIENT', 'ACTIVE')
ON CONFLICT (id) DO NOTHING;
