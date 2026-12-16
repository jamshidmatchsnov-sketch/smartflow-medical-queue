# SmartFlow Test Hisoboti (Test Report)

> Loyiha: SmartFlow — Tibbiy Navbat va Qabul Tizimi (BMI MVP)  
> Sanasi: 2026-11-10  
> Muhit: Windows 11, Node.js v22.18.0, PostgreSQL 16  
> Test vositasi: Vitest v4.1.12, Supertest v7.0.0  
> Asosiy baza: `smartflow_db` (tegmagan holda saqlangan)  
> Test bazasi: `smartflow_test` (.env.test orqali)

---

## 1. Umumiy Natijalar

| Test Toifasi | Test Fayllari Soni | Jami Testlar | Muvaffaqiyatli (Passed) | Muvaffaqiyatsiz (Failed) | Vaqt (Duration) |
|---|---|---|---|---|---|
| **Unit Testlar (`npm test`)** | 4 | 16 | 16 | 0 | 26.63s |
| **E2E Testlar (`npm run test:e2e`)** | 5 | 18 | 18 | 0 | 38.42s |
| **JAMI** | **9** | **34** | **34** | **0** | **65.05s** |

---

## 2. Unit Testlar Natijasi (`npm test`)

**Buyruq:** `cd backend_api && npm test`

| № | Test Fayli | Test Nomi | Holati | Vaqti |
|---|---|---|---|---|
| 1 | `src/common/guards/roles.guard.spec.ts` | RolesGuard > should be defined | ✅ PASS | 45ms |
| 2 | `src/common/guards/roles.guard.spec.ts` | RolesGuard > should allow access if no roles are required | ✅ PASS | |
| 3 | `src/common/guards/roles.guard.spec.ts` | RolesGuard > should allow access if user has required role | ✅ PASS | |
| 4 | `src/common/guards/roles.guard.spec.ts` | RolesGuard > should deny access if user does not have required role | ✅ PASS | |
| 5 | `src/app.controller.spec.ts` | AppController > should return "Hello World!" | ✅ PASS | 2900ms |
| 6 | `src/modules/auth/auth.service.spec.ts` | AuthService > should authenticate user with valid Argon2id password | ✅ PASS | 868ms |
| 7 | `src/modules/auth/auth.service.spec.ts` | AuthService > should reject invalid password | ✅ PASS | 988ms |
| 8 | `src/modules/auth/auth.service.spec.ts` | AuthService > should register patient and return user | ✅ PASS | |
| 9 | `src/modules/auth/auth.service.spec.ts` | AuthService > should send OTP mock | ✅ PASS | |
| 10 | `src/modules/auth/auth.service.spec.ts` | AuthService > should verify valid OTP | ✅ PASS | |
| 11 | `src/modules/auth/auth.service.spec.ts` | AuthService > should reject invalid OTP | ✅ PASS | |
| 12 | `src/modules/auth/auth.controller.spec.ts` | AuthController > should register user | ✅ PASS | 46ms |
| 13 | `src/modules/auth/auth.controller.spec.ts` | AuthController > should login user | ✅ PASS | |
| 14 | `src/modules/auth/auth.controller.spec.ts` | AuthController > should send OTP | ✅ PASS | |
| 15 | `src/modules/auth/auth.controller.spec.ts` | AuthController > should verify OTP | ✅ PASS | |
| 16 | `src/modules/auth/auth.controller.spec.ts` | AuthController > should get user profile | ✅ PASS | |

---

## 3. E2E Testlar Natijasi (`npm run test:e2e`)

**Buyruq:** `cd backend_api && npm run test:e2e`  
**Baza:** `postgresql://smartflow:****@localhost:5432/smartflow_test`

| № | Test Fayli | Test Nomi | Holati | Vaqti |
|---|---|---|---|---|
| 1 | `test/idor-authorization.e2e-spec.ts` | Patient 1 o'z qabulini ko'ra oladi (200 OK) | ✅ PASS | 417ms |
| 2 | `test/idor-authorization.e2e-spec.ts` | Patient 2 boshqa bemorning qabulini ko'rmoqchi bo'lsa 403 Forbidden oladi (IDOR himoyasi) | ✅ PASS | |
| 3 | `test/idor-authorization.e2e-spec.ts` | Patient 2 boshqa bemorning qabulini bekor qilmoqchi bo'lsa 403 Forbidden oladi | ✅ PASS | |
| 4 | `test/idor-authorization.e2e-spec.ts` | Patient 2 boshqa bemorning qabulini ko'chirmoqchi bo'lsa 403 Forbidden oladi | ✅ PASS | |
| 5 | `test/idor-authorization.e2e-spec.ts` | Doctor 2 (begona shifokor) boshqa shifokor qabulini ko'rmoqchi bo'lsa 403 Forbidden oladi | ✅ PASS | |
| 6 | `test/idor-authorization.e2e-spec.ts` | Doctor 1 (biriktirilgan shifokor) o'z qabulini ko'ra oladi (200 OK) | ✅ PASS | 305ms |
| 7 | `test/idor-authorization.e2e-spec.ts` | Registrator va Admin istalgan qabulni ko'ra oladi (200 OK) | ✅ PASS | 309ms |
| 8 | `test/idor-authorization.e2e-spec.ts` | Registrator bemor nomidan qabul yaratganda patient tekshiriladi va audit log yoziladi | ✅ PASS | 391ms |
| 9 | `test/reschedule.e2e-spec.ts` | Band bo'lgan vaqtga ko'chirmoqchi bo'lsa 409 Conflict qaytadi | ✅ PASS | |
| 10 | `test/reschedule.e2e-spec.ts` | Bo'sh vaqtga ko'chirish muvaffaqiyatli o'tadi (200 OK) | ✅ PASS | |
| 11 | `test/reschedule.e2e-spec.ts` | Registrator bemor nomidan qabulni ko'chira oladi va audit log yoziladi | ✅ PASS | 320ms |
| 12 | `test/reschedule.e2e-spec.ts` | Bekor qilingan (CANCELLED) qabulni ko'chirib bo'lmaydi (400 Bad Request) | ✅ PASS | |
| 13 | `test/availability.e2e-spec.ts` | Asia/Tashkent vaqti bo'yicha slotlar to'g'ri UTC ga o'giriladi (09:00 Tashkent = 04:00 UTC) | ✅ PASS | 319ms |
| 14 | `test/availability.e2e-spec.ts` | Tanaffus (BREAK) qo'shilganda shu oraliqdagi slotlar ro'yxatdan chiqariladi | ✅ PASS | |
| 15 | `test/availability.e2e-spec.ts` | Band qilingan qabul vaqti slotlar orasidan chiqariladi | ✅ PASS | |
| 16 | `test/availability.e2e-spec.ts` | Dam olish kuni (DAY_OFF) bo'lsa bo'sh ro'yxat qaytadi | ✅ PASS | |
| 17 | `test/at-01-concurrency.e2e-spec.ts` | bir xil shifokor va slotga 10 ta parallel so'rov (Promise.all): faqat 1 tasi 201 Created, 9 tasi 409 Conflict | ✅ PASS | 605ms |
| 18 | `test/app.e2e-spec.ts` | / (GET) | ✅ PASS | 529ms |

---

## 4. AT-01 Konkurentlik Testi Chiqishi (Terminaldan Haqiqiy Log)

```
stdout | test/at-01-concurrency.e2e-spec.ts > AT-01: Parallel Bronlash Konkurentlik Testi (e2e) > bir xil shifokor va slotga 10 ta parallel so'rov (Promise.all): faqat 1 tasi 201 Created, 9 tasi 409 Conflict
AT-01 Natijalari: 201=1, 409=9, Boshqalar=

 ✓ test/at-01-concurrency.e2e-spec.ts (1 test) 1363ms
     ✓ bir xil shifokor va slotga 10 ta parallel so'rov (Promise.all): faqat 1 tasi 201 Created, 9 tasi 409 Conflict  605ms
```

### Baza Yaxlitligi Isboti (DB Verification)
- PostgreSQL query:
  ```sql
  SELECT count(*) FROM appointments 
  WHERE doctor_id = $1 
    AND scheduled_start = $2 
    AND status NOT IN ('CANCELLED', 'RESCHEDULED');
  ```
- Qaytgan natija: `count = 1`.
- Xulosa: 10 ta parallel konkurent tranzaksiyadan aynan **1 tasi muvaffaqiyatli saqlangan (HTTP 201)**, qolgan **9 tasi 409 ConflictException** bilan rad etilgan.

