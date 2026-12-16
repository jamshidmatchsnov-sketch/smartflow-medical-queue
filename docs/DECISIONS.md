# SmartFlow — Arxitektura va Dizayn Qarorlari (DECISIONS)

> Ushbu hujjat loyiha davomida qabul qilingan arxitekturaviy va texnik qarorlarni (ADR) qayd etadi.

---

## 1. Ziddiyatlar va Qarorlar

### Z-1 — "Bitta shifoxona" vs "Ko'p klinikali platforma" (YANGILANGAN)
- **Avvalgi qaror (BEKOR QILINDI):** Loyiha bitta shifoxona uchun ishlaydi.
- **Yangi qaror (M1–M6):** SmartFlow ko'p klinikali (multi-clinic) onlayn tibbiy platformaga o'tkazildi.
  - Platformada bitta `SUPER_ADMIN` (`seed` orqali, `.env` dan), har klinikada aynan bitta `HOSPITAL_ADMIN` (DB partial unique index), klinika xodimlari (`DOCTOR`, `REGISTRAR`) va ochiq ro'yxatdan o'tadigan bemorlar (`PATIENT`) mavjud.
  - Bemorlarga faqat `status = 'ACTIVE'` klinikalar ko'rinadi (`PENDING`, `REJECTED`, `SUSPENDED` yashirin).

### Z-8 — Fon ishlari, Auth/OTP va Socket.IO uchun RLS kontekst strategiyasi (S1)
- **Muammo:** `smartflow_app` roli `NOSUPERUSER` va `NOBYPASSRLS` bo'lib, barcha klinika jadvallarida `ENABLE` + `FORCE ROW LEVEL SECURITY` yoqilgan. Biroq:
  1. Login, OTP/Telegram tasdiqlash va `JwtStrategy` so'rov konteksti (`app.current_user_id`, `app.current_role`) o'rnatilishidan oldin ishlaydi; shuningdek `users.password_hash` va `otp_codes` boshqa foydalanuvchilarga ko'rinmasligi shart.
  2. Fon ishlari (`OutboxService` poller, `QueuesService` grace period scheduler), `QueuesGateway` va `QueueSnapshotService` (bemor uchun `patientsAhead` hisoblash) esa HTTP so'rovidan tashqarida yoki boshqa bemorlar qatorlarini o'qimasdan navbat statistikasini olishi kerak.
- **Tanlangan qaror:**
  1. **Per-clinic context iteration (fon ishlari):** `OutboxService.processOutboxEvents` va `QueuesService.processGracePeriodExpirations` avval faol klinikalar ro'yxatini oladi, so'ngra **har bir klinika (`hospital_id`) uchun alohida tranzaksiya** ochib, `set_config('app.current_role', 'HOSPITAL_WORKER', true)` va `set_config('app.current_hospital_id', hospitalId, true)` o'rnatadi. Shunday qilib bir klinika fon iteratsiyasi boshqa klinika qatorlarini ko'rmaydi.
  2. **Cheklangan `SECURITY DEFINER` funksiyalar (`SET search_path = public, pg_temp`):** Faqat tor maqsadli funksiyalar uchun ishlatiladi:
     - `auth_find_user_for_login`, `auth_find_user_for_jwt`, `auth_find_user_by_phone`, `auth_find_user_by_telegram`, `auth_create_patient`, `auth_update_user_verification`;
     - `auth_otp_*` va `auth_vt_*` (natijada `smartflow_app` oddiy `SELECT` bilan hech qachon `users.password_hash` yoki `otp_codes` ni o'qiy olmaydi);
     - `get_queue_public_stats(queue_id)` (bemorga boshqa bemorlarning PII/qatorlarini ko'rsatmasdan faqat pozitsiya va `waitingCount` beradi);
     - `ensure_doctor_queue` va `get_active_hospital_ids_for_worker`.
  3. **Bitta ulanish (`AsyncLocalStorage` + `DbContextService`):** Har HTTP so'rovida `RlsTransactionInterceptor` bitta `QueryRunner` tranzaksiyasi ochib `set_config(..., true)` o'rnatadi; barcha servislar `DbContextService.getRepository(...)` va `runInTransaction(...)` orqali aynan shu ulanishdan foydalanadi. `SET LOCAL` tranzaksiya yakunida avtomatik tozalanadi.

### Z-2 — Papka strukturasi
- **Ziddiyat:** TZ §9 monorepo (`apps/web`, `apps/api`) taklif qiladi, AGENTS.md esa alohida papkalarni belgilaydi.
- **Qaror:** AGENTS.md qoidasi asos:
  - `backend_api/` — NestJS + TypeScript + PostgreSQL + Socket.IO + internal worker.
  - `mobile_app/` — Bemor PWA (React + Vite + TypeScript).
  - `web_admin/` — Shifokor, registrator, admin boshqaruv paneli (React + Vite + TypeScript).
  - `database_docs/` — Migratsiyalar, seed skriptlari, ER-diagramma va DB hujjatlari.

### Z-3 & Z-4 — Background Worker va Xabarlar navbati
- **Ziddiyat:** TZ Redis/BullMQ va alohida worker jarayonini taklif qiladi.
- **Qaror (BMI MVP):** Tashqi Redis talab qilinmaydi. NestJS ichida `@nestjs/schedule` yordamida transactional outbox jadvali har 5 sekundda poller orqali tekshiriladi. Kechikkan bemorlarni grace period bo'yicha avtomatik o'tkazish ham NestJS cron/interval orqali bajariladi.

### Z-5 — Ommaviy sahifa va katalog
- **Ziddiyat:** TZ §4 "shifoxonalar ro'yxati" deb yozilgan.
- **Qaror:** Bitta shifoxona bo'lgani uchun, asosiy katalog ushbu shifoxonaning bo'limlari, xizmatlari va shifokorlar ro'yxatiga yo'naltiriladi.

### Z-6 — `mobile_app` formati
- **Qaror:** React + Vite PWA. Native Swift/Kotlin ilovasi yo'q. Manifest, Service Worker (Workbox/cache-first) va iOS "Add to Home Screen" yo'riqnomasi qo'llanadi.

### Z-7 — Naming Strategy va Database Konventsiyalari
- **Qaror:** TypeORM entity'lari TypeScript konventsiyasiga binoan camelCase maydon nomlarini (`isActive`, `createdAt`, `hospitalId`) ishlatadi. PostgreSQL ma'lumotlar bazasida esa barcha ustun va jadval nomlari snake_case (`is_active`, `created_at`, `hospital_id`) formatida saqlanadi.
- Ushbu nomuvofiqlikni bartaraf qilish uchun asosiy ilova (`app.module.ts`), test sozlamalari hamda `seed.ts` skriptida majburiy tarzda `SnakeNamingStrategy` ulanadi.
- **Vaqt zonalari:** Barcha vaqtlar ma'lumotlar bazasida `timestamptz` (UTC) formatida saqlanadi. Shifokorlar ish jadvallari, tanaffuslar va qabullarni ko'rsatish/hisoblash qat'iy `Asia/Tashkent` (+05:00) vaqt zonasida amalga oshiriladi.

---

## 2. Texnik Qarorlar

- **ORM:** TypeORM (NestJS bilan to'liq integratsiya, migratsiyalar CLI).
- **Autentifikatsiya:**
  - Bemor: SMS OTP (BMI MVP chegarasida kod konsolga chiqariladi).
  - Shifoxona xodimlari: Telefon raqam + Argon2id bilan hash qilingan parol.
  - Sessiya: Xavfsiz HttpOnly JWT cookie.
- **RBAC:** `PATIENT`, `DOCTOR`, `REGISTRAR`, `HOSPITAL_ADMIN`, `SUPER_ADMIN`.
- **Lokal muhit:** PostgreSQL 16 `docker-compose.yml` orqali.
- **Lokalizatsiya (i18n):** O'zbek va rus tillari (`uz.json`, `ru.json`).

---

## Ko'p Klinikali Platforma Qarorlari (A–E Fazalar)

- **A-1 (PostgreSQL 16 + `FORCE RLS` + `SECURITY DEFINER`):** PostgreSQL 16 da superuser bo'lmagan `smartflow` roli `ALTER FUNCTION ... SET "app.current_role"` buyrug'ini bajara olmaydi (`42501`). Shu sababli `app_current_role()` funksiyasi `current_user = 'smartflow'` holatida `'SUPER_ADMIN'` qaytaradi; ilova doim `smartflow_app` (`NOSUPERUSER`, `NOBYPASSRLS`) bilan ulangani uchun RLS barcha oddiy so'rovlarda qat'iy ishlaydi va faqat tor `SECURITY DEFINER` funksiyalar (login, OTP, Telegram sessiya, navbat raqami) chegarasida xavfsiz bajariladi (`1700000000004`, `006`, `007`).
- **A-2 (OTP urinishlarini alohida tranzaksiyada qayd etish):** Noto'g'ri kod kiritilganda `BadRequestException` HTTP so'rov tranzaksiyasini rollback qiladi; shuning uchun `auth_otp_verify_and_consume` alohida `dbContext.runWithContext` tranzaksiyasida bajariladi va 5/5 urinish cheklovi kafolatlanadi.
- **B-1 (Geolokatsiya maxfiyligi):** Foydalanuvchi koordinatalari server bazasiga saqlanmaydi va `RedactingLogger` orqali loglardan o'chiriladi (`[REDACTED]`). Geolokatsiya rad etilsa viloyat/tuman tanlash yoki xaritada nuqta bosish majburiy zaxira sifatida ishlaydi.
- **C-1 (Vaqtinchalik parol va birinchi kirishda almashtirish):** `SUPER_ADMIN` yangi klinika qo'shganda (`verificationMethod = JOYIDA`) hamda `HOSPITAL_ADMIN` shifokor/registrator qo'shganda `crypto.randomInt` bilan 12-belgili parol yaratiladi, faqat bir marta javobda ko'rsatiladi va `must_change_password = true` orqali birinchi kirishda parolni o'zgartirish majburiy qilinadi.
- **D-1 (Platforma bo'ylab telefon unikalligi):** `HOSPITAL_ADMIN` RLS ostida boshqa klinikalar foydalanuvchilarini ko'rmaydi; shuning uchun yangi shifokor/registrator yaratishda telefon bandligi `auth_find_user_by_phone` (`SECURITY DEFINER`) orqali tekshirilib aniq `409 Conflict` qaytariladi.
- **E-1 (i18n sifati):** `scripts/i18n-check.mjs` (`npm run i18n:check`) har ikki frontend ilovada (`mobile_app`, `web_admin`) `uz.json`/`ru.json` tengligini va kodda xom kalit qolmaganini avtomatik tekshiradi.
