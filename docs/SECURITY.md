# SmartFlow — Xavfsizlik Arxitekturasi va Tahdidlar Tahlili (`docs/SECURITY.md`)

> Ushbu hujjat SmartFlow ko'p klinikali tibbiy platformasining xavfsizlik mexanizmlari, ma'lumotlar bazasi izolyatsiyasi (RLS), shifrlash, kirish nazorati va qolgan xavflarini hujjatlashtiradi.

---

## 1. Tahdidlar Modeli va Himoya Mexanizmlari

| # | Tahdid | Himoya mexanizmi | Koddagi joylashuvi |
|---|--------|------------------|--------------------|
| 1 | **Klinikalararo ma'lumot sizib chiqishi (Cross-tenant IDOR / dastur filtri unutilishi)** | PostgreSQL Row Level Security (`ENABLE` + `FORCE ROW LEVEL SECURITY`), har so'rov tranzaksiyasida `AsyncLocalStorage` + `SET LOCAL` (`app.current_hospital_id`, `app.current_role`, `app.current_user_id`), servislarda qo'shimcha RBAC/hospitalId tekshiruvlari | `backend_api/src/migrations/1700000000003-SecurityRlsAndVerification.ts`, `backend_api/src/database/db-context.service.ts`, `backend_api/src/common/interceptors/rls-transaction.interceptor.ts` |
| 2 | **DB rolidan oshib ketish / sxema buzilishi** | Ilova kam huquqli `smartflow_app` (`NOSUPERUSER`, `NOBYPASSRLS`, jadval egasi emas) roli bilan ishlaydi; `DROP/ALTER/TRUNCATE` taqiqlangan. Migratsiyalar alohida `smartflow` roli bilan yurgiziladi | `backend_api/src/app.module.ts`, `backend_api/src/database/data-source.ts` |
| 3 | **Parol xeshi va OTP kodlarining oqib chiqishi** | Parollar `Argon2id` bilan xeshlanadi. `smartflow_app` rolida `users.password_hash` ustuniga `SELECT` huquqi `REVOKE` qilingan; `otp_codes` va `verification_tokens` RLS bilan yopilgan va faqat tor `SECURITY DEFINER` funksiyalar orqali tekshiriladi | `backend_api/src/modules/auth/auth.service.ts`, `backend_api/src/modules/users/users.service.ts`, `1700000000003-SecurityRlsAndVerification.ts` |
| 4 | **Tibbiy ma'lumotlarning bazada ochiq saqlanishi** | Tashxis, klinik izohlar, retsept va allergiya maydonlari uchun `AES-256-GCM` autentifikatsiyali shifrlash (`EncryptionService`), tasodifiy 12-baytli IV va kalit identifikatori (`ENCRYPTION_KEY_ID`) + kalit almashtirish (`ENCRYPTION_PREVIOUS_KEYS`). Kalit yo'q yoki 32 bayt bo'lmasa ilova ishga tushmaydi | `backend_api/src/common/security/encryption.service.ts` |
| 5 | **Audit jurnalining o'zgartirilishi** | `audit_logs` jadvaliga `smartflow_app` rolida faqat `SELECT` va `INSERT` ruxsat etilgan; `UPDATE` va `DELETE` bazaviy huquq darajasida o'chirilgan | `1700000000003-SecurityRlsAndVerification.ts` |
| 6 | **CSRF, XSS va HTTP sarlavha hujumlari** | `helmet`, qat'iy `CORS_ORIGINS`, `HttpOnly + SameSite=lax + Secure (prod)` cookie, cookie-asosli mutatsiyalar uchun double-submit `CsrfGuard` (`X-CSRF-Token` == `csrf_token`) | `backend_api/src/main.ts`, `backend_api/src/common/guards/csrf.guard.ts`, `backend_api/src/modules/auth/auth.controller.ts` |
| 7 | **SQL in'eksiya va kiritish hujumlari** | TypeORM parametrlangan so'rovlar (`$1, $2`), global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, `ParseUUIDPipe` | `backend_api/src/main.ts` |
| 8 | **Brute-force va DoS** | Global `ThrottlerGuard` hamda OTP/Telegram sessiyalari uchun IP va telefon raqami bo'yicha alohida tezlik cheklovi | `backend_api/src/app.module.ts`, `backend_api/src/modules/auth/auth.service.ts` |
| 9 | **Loglarda maxfiy ma'lumot va joylashuv sizib chiqishi** | `RedactingLogger` telefon raqamlari, JWT, parol, OTP, token, fayl yo'llari hamda `lat`/`lng`/`latitude`/`longitude` koordinatalarini `[REDACTED]` qiladi; foydalanuvchi joylashuvi serverga saqlanmaydi; TypeORM loglari faqat `['error', 'warn']` | `backend_api/src/common/logger/redacting-logger.ts`, `backend_api/src/common/filters/all-exceptions.filter.ts` |
| 10 | **Sirlarni repoga chiqarish** | `.env`, `.env.test`, `storage/` `.gitignore` da; CI da `gitleaks` va `npm audit`; `SUPER_ADMIN` paroli faqat `.env` dan va >=12 belgi sharti bilan tekshiriladi; UI da qattiq yozilgan parol yo'q | `.gitignore`, `.github/workflows/ci.yml`, `backend_api/src/database/seed.ts` |
| 11 | **Telegram bot kontakti soxtalashtirish va enumeratsiya** | Faqat `contact.user_id === from.id` va telefon mosligi tekshiriladi; bir Telegram akkaunt = bitta telefon (1-to-1 unique index); `/auth/login/start` bir xil javob qaytaradi; 6-xonali kod SHA-256 xeshlanadi, 5 daqiqa TTL, 5 urinish (alohida tranzaksiyada qayd etiladi), 60s qayta yuborish cheklovi | `backend_api/src/modules/auth/telegram-bot.service.ts`, `backend_api/src/modules/auth/auth.service.ts`, `1700000000006-TelegramRegistrationAuth.ts` |
| 12 | **Vaqtinchalik parol va majburiy almashtirish** | `SUPER_ADMIN` klinika qo'shganda va `HOSPITAL_ADMIN` xodim qo'shganda kriptografik 12-belgili parol yaratiladi (`crypto.randomInt`), faqat 1 marta javobda qaytadi (logga yozilmaydi) va `must_change_password=true` orqali birinchi kirishda almashtirish majburiy | `backend_api/src/common/utils/password.util.ts`, `backend_api/src/modules/auth/auth.service.ts`, `1700000000007-SuperAdminAndPasswordChange.ts` |

---

## 2. Shifrlash va Qidiruv Cheklovi

- `EncryptionService` AES-256-GCM algoritmidan va har bir shifrlashda yangi tasodifiy 96-bit IV dan foydalanadi (`enc:<keyId>:<iv>:<tag>:<ciphertext>`).
- **Muhim cheklov:** Tasodifiy IV sababli shifrlangan maydonlar (tashxis, retsept matni, allergiya izohi) deterministik emas, shuning uchun ular bo'yicha PostgreSQL `WHERE ... =` yoki `ILIKE` qidiruvi amalga oshirilmaydi va qo'llab-quvvatlanmaydi. Qidiruvlar faqat shifrlanmagan indeksli maydonlar (masalan `patient_id`, `doctor_id`, `created_at`) orqali bajariladi.

---

## 3. Jadvallar Bo'yicha Row Level Security (RLS) Ro'yxati

Barcha ilova jadvallarida `ENABLE ROW LEVEL SECURITY` va `FORCE ROW LEVEL SECURITY` yoqilgan:

| Jadval | RLS holati | Siyosat mantig'i va sababi |
|--------|------------|---------------------------|
| `hospitals` | ENABLE + FORCE | `ACTIVE` klinikalar hammaga; `PENDING`/`REJECTED`/`SUSPENDED` faqat `SUPER_ADMIN` va o'z klinikasi xodimlariga |
| `hospital_specialties` | ENABLE + FORCE | `ACTIVE` klinika yo'nalishlari hammaga; tahrirlash faqat o'z klinikasi / `SUPER_ADMIN` |
| `hospital_exceptions` | ENABLE + FORCE | `ACTIVE` klinika istisnolari hammaga; tahrirlash faqat o'z klinikasi / `SUPER_ADMIN` |
| `services` | ENABLE + FORCE | `ACTIVE` klinika xizmatlari hammaga; tahrirlash faqat o'z `hospital_id` adminiga |
| `doctors` | ENABLE + FORCE | `ACTIVE` klinika shifokorlari hammaga; tahrirlash faqat o'z `hospital_id` adminiga |
| `doctor_schedule_templates` | ENABLE + FORCE | `ACTIVE` klinika jadvallari o'qilishi hammaga (slot hisoblash); yozish faqat o'z klinikasiga |
| `doctor_schedule_exceptions` | ENABLE + FORCE | `ACTIVE` klinika istisnolari o'qilishi hammaga; yozish faqat o'z klinikasiga |
| `appointments` | ENABLE + FORCE | Xodimlar faqat o'z `hospital_id`; `PATIENT` faqat o'z `patient_id` (istalgan `ACTIVE` klinikada) |
| `queues` | ENABLE + FORCE | Xodimlar faqat o'z `hospital_id`; `PATIENT` `ACTIVE` klinika navbatlarini ko'radi (`ensure_doctor_queue` orqali yaratiladi) |
| `queue_tickets` | ENABLE + FORCE | Xodimlar faqat o'z `hospital_id`; `PATIENT` faqat o'z `patient_id` qatorlarini ko'radi (boshqa bemor PII yashirin; statistika `get_queue_public_stats` orqali) |
| `queue_events` | ENABLE + FORCE | Xodimlar o'z `hospital_id`; `PATIENT` faqat o'z `actor_id` eventlarini ko'radi/yozadi |
| `medical_records` | ENABLE + FORCE | Faqat o'z `hospital_id` shifokor/admini va tegishli `PATIENT` (`patient_id`) |
| `prescriptions` | ENABLE + FORCE | Faqat o'z `hospital_id` shifokor/admini va tegishli `PATIENT` (`patient_id`) |
| `prescription_audit` | ENABLE + FORCE | Faqat o'z `hospital_id` shifokor/admini va `SUPER_ADMIN` |
| `allergies` | ENABLE + FORCE | Tegishli `PATIENT` va uning klinikasi shifokor/admini (`hospital_id IS NULL OR hospital_id = joriy`) |
| `notifications` | ENABLE + FORCE | Faqat egasi (`user_id = current_user_id`), klinika xodimi yoki `SUPER_ADMIN` |
| `outbox_events` | ENABLE + FORCE | Klinika konteksti (`hospital_id`) bo'yicha izolyatsiyalangan; fon polleri har klinika uchun alohida kontekstda aylanadi |
| `users` | ENABLE + FORCE | `password_hash` ustuni `smartflow_app` uchun `REVOKE SELECT`; `SELECT` faqat o'z profili, klinika xodimlari, aktiv shifokorlar yoki `SUPER_ADMIN`; login/JWT `SECURITY DEFINER` orqali |
| `otp_codes` | ENABLE + FORCE | To'g'ridan-to'g'ri kirish faqat `SUPER_ADMIN` ga; barcha OTP operatsiyalari `auth_otp_*` `SECURITY DEFINER` funksiyalari orqali |
| `verification_tokens` | ENABLE + FORCE | To'g'ridan-to'g'ri kirish faqat `SUPER_ADMIN` ga; barcha operatsiyalar `auth_vt_*` `SECURITY DEFINER` funksiyalari orqali |
| `audit_logs` | ENABLE + FORCE | Faqat `INSERT` va `SELECT` (`UPDATE`/`DELETE` yo'q); `HOSPITAL_ADMIN` faqat o'z `hospital_id` sini ko'radi |
| `specialties` | ENABLE + FORCE | Global katalog: `SELECT` hammaga, yozish faqat `SUPER_ADMIN` |
| `migrations` | Yo'q (TypeORM tizim jadvali) | Faqat `smartflow` migrator roli foydalanadi |

---

## 4. Qolgan Xavflar (Halol Baholash)

1. **Dastur serverining to'liq buzilishi (RCE / Server Compromise):**
   - PostgreSQL RLS ilova ichidagi dasturiy xatolardan (masalan, so'rovda `WHERE hospital_id = ...` filtrini unutib qo'yishdan) ishonchli himoya qiladi.
   - **Lekin** agar tajovuzkor Node.js backend serverini to'liq egallab olsa, u jarayon xotirasidan DB ulanish parolini, `ENCRYPTION_KEY` ni olib yoki `set_config('app.current_role', 'SUPER_ADMIN', true)` chaqirib RLS ni chetlab o'tishi mumkin. Shuning uchun RLS tizim xavfsizligining bir qatlami bo'lib, OS/konteyner izolyatsiyasi, TLS va kalitlar boshqaruvi (KMS/Vault) o'rnini bosmaydi.
2. **JWT bekor qilish (Revocation):**
   - Access token muddati tugaguncha (masalan 15 daqiqa) amal qiladi; tezkor sessiyani bekor qilish uchun kelajakda Redis blacklist qo'shilishi kerak (MVP chegarasida Redis yo'q).
3. **Lokal fayl saqlash va virus skanerlash:**
   - M2 da yuklanadigan klinika hujjatlari magic-byte va hajm bo'yicha tekshiriladi, lekin Antivirus/ClamAV skaneri ishlab chiqarish (production) muhitida alohida qo'shilishi tavsiya etiladi.
4. **DB TLS (`DB_SSL=true`):**
   - Ishlab chiqarish muhitida `DB_SSL=true` va `DB_SSL_REJECT_UNAUTHORIZED=true` majburiy yoqilishi kerak; lokal PostgreSQL 16 dev muhitida esa sukut bo'yicha o'chirilgan.
5. **Telegram long-polling vs webhook:**
   - Rivojlanish muhitida `TELEGRAM_MODE=polling` ishlatiladi (bir vaqtda ikki nusxa ishga tushsa Telegram 409 konflikti ogohlantirishi chiqadi). Ishlab chiqarishda HTTPS webhook (`secret_token` sarlavhasi bilan) ga o'tish tavsiya etiladi.
6. **Xarita plitkalari (OpenStreetMap):**
   - Bemor ilovasi va admin paneli Leaflet + OpenStreetMap (`tile.openstreetmap.org`) dan foydalanadi; Helmet CSP faqat `tile.openstreetmap.org` tasvirlariga ruxsat beradi, Service Worker esa xarita plitkalarini keshlamaydi (`NetworkOnly`). Yuqori yuklamada o'z tile serveri yoki tijoriy tile provayderiga o'tish talab etiladi.

---

## 5. Zaxira Nusxa (Backup) va Tiklash Tartibi

- **Zaxira nusxa (faqat jadval egasi `smartflow` yoki `postgres` bilan):**
  ```bash
  pg_dump -h localhost -U smartflow -d smartflow_db --format=custom --file=backup_$(date +%Y%m%d_%H%M%S).dump
  ```
- **Tiklash:**
  ```bash
  pg_restore -h localhost -U smartflow -d smartflow_db --clean --if-exists backup_YYYYMMDD_HHMMSS.dump
  ```
- **Muhim:** Zaxira nusxalar bilan birga `.env` dagi `ENCRYPTION_KEY` va `ENCRYPTION_PREVIOUS_KEYS` ham alohida xavfsiz joyda saqlanishi shart — kalitsiz shifrlangan tibbiy maydonlarni tiklab bo'lmaydi.

