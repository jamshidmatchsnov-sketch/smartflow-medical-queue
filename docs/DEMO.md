# SmartFlow — 7 Daqiqalik Namoyish Senariysi (`docs/DEMO.md`)

> Ushbu hujjat BMI himoyasi uchun amaliy namoyish ketma-ketligini beradi. Barcha ma'lumotlar sun'iy (seed). **Parollar bu hujjatda saqlanmaydi** — ular faqat lokal `.env` faylida yoki tizim yaratgan bir martalik vaqtinchalik parol oynasida mavjud.

---

## Tayyorgarlik (namoyishdan oldin)

1. PostgreSQL 16 ishlab turganiga ishonch hosil qiling (`smartflow_db` migratsiyalari va seed yuklangan).
2. Uchta servisni ishga tushiring:
   - Backend API: `http://localhost:3000` (`npm --prefix backend_api run start:prod`)
   - Bemor PWA: `http://localhost:5173` (`npm --prefix mobile_app run dev`)
   - Admin / Xodimlar paneli: `http://localhost:5174` (`npm --prefix web_admin run dev`)
3. Demo rollar (parollar `.env` dagi `SUPER_ADMIN_PASSWORD` va `SEED_STAFF_PASSWORD` orqali):
   - **SUPER_ADMIN** — `.env` dagi `SUPER_ADMIN_PHONE`
   - **HOSPITAL_ADMIN (Urganch Markaziy)** — `+998778201108`
   - **HOSPITAL_ADMIN (Shifo Plus Toshkent)** — `+998900000003`
   - **REGISTRAR (Urganch Markaziy)** — `+998900000002`
   - **DOCTOR (Kardiolog, Urganch Markaziy)** — `+998901111111`
   - **PATIENT** — bemor ilovasida Telegram bot orqali jonli ro'yxatdan o'tadi.

---

## 7 Daqiqalik Namoyish Rejasi

### 1-daqiqa: Bemor ro'yxatdan o'tishi (Telegram Bot, `http://localhost:5173`)
1. Bemor PWA ni oching, tilni `UZ` / `RU` ga almashtirib ko'rsating (xom i18n kaliti yo'q).
2. Profil sahifasida ism, familiya, telefon raqamini kiriting va «Shaxsiy ma'lumotlarimni qayta ishlashga roziman» belgisini qo'ying.
3. «Telegram'da tasdiqlash» tugmasini bosing -> Telegram bot ochiladi -> «Raqamingizni ulashing» orqali **o'z raqamini** yuboradi (`contact.user_id === from.id` tekshiruvi).
4. Bot yuborgan 6 xonali kodni 6 katakli maydonga kiriting -> bemor HttpOnly cookie + CSRF sessiya bilan tizimga kiradi.

### 2–3-daqiqalar: Yo'nalish tanlash, geolokatsiya va eng yaqin klinikalar
1. Bosh sahifada yo'nalish tanlang (masalan, **Stomatologiya** yoki **Kardiologiya**).
2. Geolokatsiya ruxsati tushuntirish oynasini ko'rsating (joylashuv serverga saqlanmasligi va loglardan redaksiyalanishi aytiladi).
3. Joylashuvni tasdiqlang (yoki zaxira sifatida **Xorazm viloyati / Urganch shahri** ni tanlang / xaritada nuqta bosing).
4. Leaflet + OpenStreetMap xaritasi va klinika ro'yxati sinxron ko'rinishini ko'rsating:
   - Masofa `~km` bo'yicha tartiblangan (Urganch atrofida 3 ta klinika turli masofada + Xiva 24/7).
   - Ochiq/yopiq belgilari: yashil (*Hozir ochiq*), 24 soat (*24 soat ochiq*), kulrang (*Yopiq, ertaga ... da ochiladi* — Xorazm Dent & Kardio).
   - «Hozir ochiq» filtrini yoqib ko'rsating; PENDING klinika (Samarqand) bemorga ko'rinmasligini ta'kidlang.

### 4-daqiqa: Qabulga yozilish va jonli navbat
1. Eng yaqin klinikada «Qabulga yozilish» tugmasini bosing -> shu klinikaning shu yo'nalishdagi shifokorlari chiqadi.
2. Sana va bo'sh slotni tanlab qabulni bron qiling (backend tranzaksiyasi ikki marta bron qilishni bloklaydi).
3. «Mening qabullarim» bo'limida yangi bronni va jonli navbat holatini ko'rsating.

### 5-daqiqa: SUPER_ADMIN paneli (`http://localhost:5174`)
1. `SUPER_ADMIN` hisobi bilan kiring -> platforma statistikasi (ACTIVE, PENDING, SUSPENDED, REJECTED klinikalar, bemorlar, qabullar).
2. «Klinikalar» bo'limida «+ Klinika qo'shish» formasini oching: klinika ma'lumotlari + xaritada nuqta qo'yish + ish vaqti + yo'nalishlar + klinika admini ma'lumotlari.
3. Yaratish tugmasini bosing -> klinika `ACTIVE` (`JOYIDA`) holatida yaratiladi va tizim yaratgan **bir martalik vaqtinchalik parol** ko'rsatiladi.
4. «Yo'nalishlar katalogi» va «Audit loglari» bo'limlarini ko'rsating (har bir harakat qayd etilgan).

### 6-daqiqa: Klinika Admini va birinchi kirishda majburiy parol almashtirish
1. Yangi yaratilgan klinika admini (yoki mavjud Urganch klinika admini) bilan kiring; yangi admin uchun **parolni almashtirish majburiy** oynasini ko'rsating.
2. Klinika profilida xaritadan joylashuvni tahrirlash, haftalik ish vaqti/24 soat va bayram/istisno kunlarini qo'shishni ko'rsating.
3. «Xodimlar» bo'limida yangi shifokor yoki registrator qo'shishni ko'rsating (faqat o'z klinikasi, boshqa klinika ma'lumotlari PostgreSQL RLS orqali yopiq).

### 7-daqiqa: Xavfsizlik va test natijalari (Ustoz savollari uchun)
1. `docs/SECURITY.md` ni ko'rsating: `smartflow_app` (`NOSUPERUSER`, `NOBYPASSRLS`), barcha jadvallarda `ENABLE + FORCE ROW LEVEL SECURITY`, `audit_logs` faqat `INSERT/SELECT`, AES-256-GCM shifrlash, Argon2id parollar, log redaksiyasi.
2. Terminalda `npm --prefix backend_api run test:e2e` natijalarini ko'rsating (A klinika B klinika ma'lumotini ko'ra olmasligi, SQL in'eksiya, tokensiz POST rad etilishi, `smartflow_app` jadval o'chira olmasligi).

