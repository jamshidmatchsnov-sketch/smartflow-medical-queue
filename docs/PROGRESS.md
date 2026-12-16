# SmartFlow — Rivojlanish Jarayoni (`docs/PROGRESS.md`)

> Har bir faza yakunida yangilanadi. Yangi suhbatda aynan shu fayl va `docs/DECISIONS.md` asosida davom ettiriladi.

## Fazalar Holati

| Faza | Nomi | Holat | Izoh |
|------|------|-------|------|
| **0-FAZA** | Kirish, hujjatlar, idempotent migratsiya huquqlari, build/lint/test | ✅ **Yakunlandi** | Build, lint (`0 error`), 33/33 unit, **34/34 E2E + S1 xavfsizlik testlari `smartflow_app` bilan o'tdi**. Commit: `chore(db): idempotent smartflow_app grants, RLS refinements, and green baseline` |
| **A-FAZA** | Telegram orqali ro'yxatdan o'tish va kirish (`mobile_app` + `backend_api`) | ✅ **Yakunlandi** | Migratsiya `006`, `TelegramBotService` (polling + 409 + `/help` + `contact.user_id === from.id` + telefon mosligi + 6-xonali kod), `/auth/register/start`, `/auth/login/start`, `/auth/verify`, `/auth/resend`, `/auth/session/:token/status`, `mobile_app` UI, 38/38 E2E (`smartflow_app`). Commit: `feat(auth): Telegram bot registration, hashed OTP verification, and mobile_app auth flow` |
| **B-FAZA** | Xizmat tanlash, geolokatsiya va eng yaqin klinikalar (Leaflet + OSM) | ✅ **Yakunlandi** | `GET /hospitals/nearby` (bounding box + Haversine + Asia/Tashkent ochiq/yopiq/yarim tun/24 soat/istisno), `/hospitals/locations`, `lat`/`lng` log redaksiyasi, Helmet OSM CSP, `mobile_app` Leaflet xarita + zaxira viloyat/xarita nuqta, 39/39 unit + 42/42 E2E (`smartflow_app`). Commit: `feat(nearby): nearby clinics Haversine API, Tashkent hours, and Leaflet map UI` |
| **C-FAZA** | Super Admin (`web_admin` + `backend_api`) | ✅ **Yakunlandi** | Migratsiya `007` (`audit_logs.details`, `auth_update_password`, `auth_find_user_password_by_id`), `POST /auth/change-password`, `/super-admin/*` (dashboard, klinikalar filtri/qidiruv, JOYIDA klinika qo'shish + bir martalik 12-belgili parol + `mustChangePassword`, holat `ACTIVE/SUSPENDED/REJECTED` sabab bilan, tahrirlash, yo'nalishlar CRUD, audit loglar), `web_admin` `SuperAdminPanel`, `MapPicker`, `ForceChangePasswordView`, 4/4 C-FAZA E2E (`smartflow_app`). Commit: `feat(super-admin): Super Admin dashboard, JOYIDA clinic onboarding, forced password change, and specialties CRUD` |
| **D-FAZA** | Klinika Admini (`web_admin` + `backend_api`) | ✅ **Yakunlandi** | `GET /admin/hospital` (yo'nalishlar bilan), `PATCH /hospital` (xarita koordinata, haftalik ish vaqti, 24 soat, yo'nalishlar), `GET/POST/DELETE /admin/hospital/exceptions`, `GET /admin/staff`, `POST /admin/staff/doctor` (shablon bilan) va `registrar` (vaqtinchalik parol), `PATCH /admin/staff/:userId/status`, `ClinicProfileTab`, `ClinicStaffTab`, 4/4 D-FAZA E2E + RLS izolyatsiya (`smartflow_app`). Commit: `feat(clinic-admin): clinic profile map/hours/exceptions, staff onboarding, and RLS isolation` |
| **E-FAZA** | Seed kengaytirish, sayqal, `i18n:check`, xavfsizlik, README/DEMO | ✅ **Yakunlandi** | Seed: 6 ACTIVE + 1 PENDING klinika, 16 shifokor (`smartflow_db` ga yuklandi); `scripts/i18n-check.mjs` (`mobile_app` 165/165, `web_admin` 264/264 — 0 xom kalit); `npm audit fix` (0 critical); `SECURITY.md`, `DECISIONS.md`, `README.md`, `DEMO.md` yangilandi; **39/39 unit + 50/50 E2E (12/12 fayl) `smartflow_app` bilan o'tdi**. Commit: `chore(release): expanded multi-clinic seed, i18n:check, security audit, and demo docs` |
| **F-FAZA** | Klinika mustaqil arizasi va hujjat yuklashi (ixtiyoriy, vaqt qolsa) | ⏳ Keyingi bosqichga | Hozircha `SUPER_ADMIN` JOYIDA qo'shish to'liq ishlaydi; mustaqil hujjat yuklash va tekshiruv chek-listi keyingi sprintga qoldirildi |

---

## 0-FAZA Natijalari (Yakunlandi)
- Hujjatlar (`AGENTS.md`, `docs/DECISIONS.md`, `docs/CLINIC_VERIFICATION.md`, `docs/DESIGN.md`, `docs/SECURITY.md`, `database_docs/ER.md`) o'qildi.
- Migratsiya `004` (`IdempotentAppGrantsAndSecurityDefiner`) va `005` (`RlsPolicyRefinements`) dev (`smartflow_db`) hamda test (`smartflow_test`) bazalarida bajarildi.
- Tekshiruvlar: `backend_api` build ✅, lint (0 xato) ✅, unit **33/33** ✅, E2E + S1 (`smartflow_app`) **34/34** ✅.

## A-FAZA Natijalari (Yakunlandi)
- Migratsiya `006` (`TelegramRegistrationAuth`) dev va test bazalarida qo'llandi.
- `TelegramBotService` (`TELEGRAM_MODE=polling`, 409 konflikt ogohlantirishi, `/start`, `/help`, `contact.user_id === from.id` va telefon mosligi), 6-xonali SHA-256 xeshlangan OTP (5 daqiqa TTL, alohida tranzaksiyada 5 urinish cheklovi, 60s resend).
- `mobile_app` Telegram ro'yxatdan o'tish/kirish UI + `test/telegram-auth-a.e2e-spec.ts` (4/4 ✅).

## B-FAZA Natijalari (Yakunlandi)
- `GET /api/v1/hospitals/nearby` (bounding box + Haversine km + Asia/Tashkent ochiq/yopiq/24 soat/yarim tun/istisno), `GET /api/v1/hospitals/locations`.
- `lat`/`lng` log redaksiyasi, Helmet OSM CSP, Service Worker `NetworkOnly` xarita plitkalari.
- `mobile_app` Leaflet + OpenStreetMap sinxron xarita va ro'yxat + majburiy zaxira (viloyat/tuman yoki xaritada nuqta).
- `hospital-hours.util.spec.ts` (6/6 ✅) va `test/nearby-hospitals-b.e2e-spec.ts` (4/4 ✅).

## C-FAZA Natijalari (Yakunlandi)
- Migratsiya `007` (`SuperAdminAndPasswordChange`) dev va test bazalarida qo'llandi.
- `POST /api/v1/auth/change-password` (Argon2id + `must_change_password = false`) va `ForceChangePasswordView`.
- `SuperAdminController` / `SuperAdminService` + `web_admin` `SuperAdminPanel` + `MapPicker` (Leaflet + OSM).
- `web_admin` login ekranidan barcha qattiq yozilgan demo parollar olib tashlandi.
- `test/super-admin-c.e2e-spec.ts` (4/4 ✅ `smartflow_app` bilan).

## D-FAZA Natijalari (Yakunlandi)
- `AdminController` / `AdminService`: klinika profili + yo'nalishlar, bayram/istisno kunlari CRUD, shifokor va registrator qo'shish (bir martalik vaqtinchalik parol + shifokor jadval shabloni), xodim holati.
- `web_admin` `ClinicProfileTab` (Leaflet `MapPicker`, haftalik ish vaqti, 24 soat, istisnolar, yo'nalishlar) va `ClinicStaffTab`.
- `test/clinic-admin-d.e2e-spec.ts` (4/4 ✅ `smartflow_app` bilan: RLS cross-clinic blok + PENDING/SUSPENDED yashirinligi).
