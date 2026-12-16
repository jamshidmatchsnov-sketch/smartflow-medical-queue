# SmartFlow — Ko'p Klinikali Onlayn Tibbiy Platforma

SmartFlow — O'zbekiston klinikalari uchun yagona ko'p tarmoqli onlayn qabul, geolokatsiya asosida eng yaqin klinikalarni topish (Leaflet + OpenStreetMap), Telegram bot orqali telefonni tasdiqlash va jonli navbat boshqaruvi (PWA) platformasi.

---

## Loyiha Tuzilishi

- `backend_api/` — NestJS + TypeScript + PostgreSQL 16 (Row Level Security) + Socket.IO + Telegram Bot
- `mobile_app/` — Bemorlar uchun PWA ilovasi (React + Vite + TypeScript + Leaflet)
- `web_admin/` — Super Admin, Klinika Admini, Shifokor va Registrator boshqaruv paneli (React + Vite + TypeScript + Leaflet)
- `database_docs/` — ER-diagramma va DB hujjatlari
- `docs/` — Arxitektura qarorlari (`DECISIONS.md`), xavfsizlik (`SECURITY.md`), tekshiruv chek-listi (`CLINIC_VERIFICATION.md`), demo senariysi (`DEMO.md`), rivojlanish holati (`PROGRESS.md`)
- `scripts/` — `i18n-check.mjs` (o'zbek/rus lokalizatsiya tekshiruvi)

---

## Docker'siz Ishga Tushirish (Lokal PostgreSQL 16)

Loyiha Docker'siz, lokal o'rnatilgan **PostgreSQL 16** bilan ishlaydi. Xavfsizlik talabiga ko'ra bazada **ikki xil rol** ishlatiladi:
- **`smartflow`** (jadval egasi) — faqat migratsiyalarni (`migration:run`) bajarish uchun.
- **`smartflow_app`** (`NOSUPERUSER`, `NOBYPASSRLS`, jadval egasi emas) — dastur, seed va barcha testlar uchun (Row Level Security to'liq ishlaydi).

### 1. PostgreSQL 16 rollari va bazalarini yaratish

`psql` orqali `postgres` superuser sifatida ulaning va quyidagilarni bajaring (parollarni o'zingiz tanlang):

```sql
-- 1. Migratsiya roli (jadval egasi)
CREATE ROLE smartflow WITH LOGIN PASSWORD '<MIGRATOR_PAROLI>';

-- 2. Ilova va testlar roli (kam huquqli, RLS majburiy)
CREATE ROLE smartflow_app WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '<APP_PAROLI>';

-- 3. Asosiy va test bazalari
CREATE DATABASE smartflow_db OWNER smartflow;
CREATE DATABASE smartflow_test OWNER smartflow;

GRANT CONNECT ON DATABASE smartflow_db TO smartflow_app;
GRANT CONNECT ON DATABASE smartflow_test TO smartflow_app;
```

Har ikkala bazada zarur kengaytmalarni yoqing:

```sql
\c smartflow_db
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

\c smartflow_test
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "btree_gist";
```

### 2. Muhit o'zgaruvchilari (`.env` va `.env.test`)

`backend_api/.env.example` dan `backend_api/.env` hamda `backend_api/.env.test` fayllarini yarating va to'ldiring:
- `DB_MIGRATOR_USER=smartflow` va `DB_MIGRATOR_PASSWORD=...`
- `DB_APP_USER=smartflow_app` va `DB_APP_PASSWORD=...`
- `JWT_SECRET` (kamida 32 belgi)
- `ENCRYPTION_KEY` (base64, aniq 32 bayt — bo'lmasa ilova ishga tushmaydi) va `ENCRYPTION_KEY_ID`
- `SUPER_ADMIN_PHONE` va `SUPER_ADMIN_PASSWORD` (kamida 12 belgi)
- `SEED_STAFF_PASSWORD` (kamida 8 belgi)

> **Muhim:** `.env` va `.env.test` fayllari `.gitignore` da — ularni hech qachon Git'ga yuklamang.

### 3. Backend API ni yig'ish, migratsiya, seed va ishga tushirish

```bash
cd backend_api
npm install
npm run build

# Migratsiyalar (smartflow roli bilan; smartflow_app huquqlari idempotent beriladi)
npm run migration:run

# Sun'iy demo ma'lumotlarni yuklash (smartflow_app roli bilan: 6 ACTIVE + 1 PENDING klinika)
npm run seed

# Ishga tushirish (production build)
npm run start:prod
```

Yoki loyiha ildiz papkasidan:
```bash
npm --prefix backend_api run start:prod
```

- API: `http://localhost:3000/api/v1`
- Swagger: `http://localhost:3000/api/docs`

### 4. Bemor PWA (`mobile_app`) va Admin Panel (`web_admin`)

```bash
# Bemor PWA (http://localhost:5173)
npm --prefix mobile_app install
npm --prefix mobile_app run dev

# Admin / Shifokor / Super Admin paneli (http://localhost:5174)
npm --prefix web_admin install
npm --prefix web_admin run dev
```

---

## Telegram Botni Sozlash (Bepul Telefon Tasdiqlash)

1. Telegram'da [@BotFather](https://t.me/BotFather) ga kiring va `/newbot` orqali bot yarating.
2. Olingan token va username ni `backend_api/.env` ga qo'shing:
   ```env
   VERIFICATION_PROVIDER=telegram
   TELEGRAM_BOT_TOKEN=<BOT_TOKEN>
   TELEGRAM_BOT_USERNAME=<bot_username>
   TELEGRAM_MODE=polling
   ```
3. Backend ishga tushganda bot avtomatik long-polling rejimida ishlaydi (bir vaqtda ikki nusxa ishga tushsa 409 konflikti haqida aniq ogohlantirish chiqadi).
4. Bemor ilovada ism, familiya, telefon va rozilik belgisini kiritadi -> bot havolasi ochiladi -> botda faqat **o'z kontakti** (`contact.user_id === from.id`) va kiritilgan telefon mos kelsagina 6 xonali kod yuboriladi.

---

## Telefonda Sinash va HTTPS Tunnel (Geolokatsiya Eslatmasi)

> **Muhim eslatma (Geolokatsiya):** Brauzer `navigator.geolocation` API'si xavfsizlik talabi bo'yicha faqat **HTTPS** manzillarida yoki **`http://localhost`** da ishlaydi. Lokal tarmoqdagi oddiy HTTP IP (`http://192.168.x.x:5173`) da brauzer joylashuvni bloklaydi — bunday holatda SmartFlow'ning majburiy zaxira rejimi (viloyat/tuman tanlash yoki xaritada nuqta bosish) avtomatik ochiladi.

Haqiqiy smartfonda geolokatsiya va PWA ni sinash uchun bepul HTTPS tunnel ishlating:

### Variant A: Cloudflare Tunnel (tavsiyali, ro'yxatdan o'tishsiz)
```bash
cloudflared tunnel --url http://localhost:5173
```

### Variant B: ngrok
```bash
ngrok http 5173
```

Olingan `https://...` manzilni telefonda oching va `backend_api/.env` dagi `CORS_ORIGINS` ga qo'shing (agar API alohida domenda bo'lsa).

---

## Testlar va Sifat Tekshiruvlari

Barcha testlar alohida `smartflow_test` bazasida va kam huquqli `smartflow_app` roli (RLS faol) bilan ishlaydi:

```bash
# Test bazasiga migratsiyalarni qo'llash (PowerShell)
$env:NODE_ENV='test'; npm --prefix backend_api run migration:run

# Backend unit testlar
npm --prefix backend_api test

# Backend E2E + xavfsizlik + RLS + Telegram + Yaqin klinikalar + Super Admin + Klinika Admini testlari
npm --prefix backend_api run test:e2e

# i18n kalitlar tengligi va xom kalitlar tekshiruvi (mobile_app + web_admin)
npm --prefix web_admin run i18n:check

# Lint va production build
npm --prefix backend_api run lint
npm --prefix mobile_app run lint
npm --prefix mobile_app run build
npm --prefix web_admin run lint
npm --prefix web_admin run build
```
