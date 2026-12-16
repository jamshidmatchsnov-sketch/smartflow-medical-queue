# SmartFlow — Mobile PWA Dizayn Qo'llanmasi

> Ushbu hujjat mobile_app (bemor PWA) uchun vizual dizayn standartlarini belgilaydi.
> Hamma frontend komponentlar va sahifalar shu qoidalarga bo'ysunishi shart.

---

## 1. Umumiy Uslub

- **Ruh:** Toza klinik, iliq va ishonchli, ko'p oq joy, yumshoq soyalar.
- Hamma ma'lumot faqat API'dan olinadi, soxta (mock/hardcode) ma'lumot yo'q.
- Shifokor surati yo'q — bosh harfli avatar ishlatiladi.
- Ikonkalar faqat `lucide-react` kutubxonasidan.

---

## 2. Ranglar

| Nomi | Qiymat | Ishlatilishi |
|---|---|---|
| **Asosiy (Primary)** | `#0E7C86` | Tugmalar, faol holat, brend |
| Primary Hover | `#0A6670` | Tugma hover holati |
| Primary Light | `#E6F4F5` | Och fon, badge, chip foni |
| **Sarlavha (Heading)** | `#1E3A5F` | h1–h4, muhim matn |
| **Sahifa foni** | `#F7FAFB` | body / sahifa orqa foni |
| **Karta yuzasi** | `#FFFFFF` | Card, Dialog, BottomSheet |
| **Chegara** | `#E3EAEE` | border, divider |
| **Asosiy matn** | `#0F2A3A` | body text, paragraflar |
| **Ikkilamchi matn** | `#5B7080` | subtitle, meta, placeholder |

### Holat ranglari

| Holat | Matn/Ikonka | Fon |
|---|---|---|
| Muvaffaqiyat (Success) | `#16A34A` | `#E8F7EE` |
| Ogohlantirish (Warning) | `#D97706` | `#FFF4E0` |
| Xato (Error) | `#DC2626` | `#FDECEC` |
| Ma'lumot (Info) | `#2563EB` | `#E8F0FE` |

---

## 3. Tipografiya

- **Shrift:** Inter (`@fontsource/inter` npm paketi orqali, CDN yo'q).
- **Fallback:** `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`.
- **O'lchamlar:** 12px / 14px / 16px / 20px / 24px / 32px.
- **Og'irlik:** 400 (normal), 500 (medium), 600 (semibold), 700 (bold).

---

## 4. Setka va O'lchamlar

- **Setka:** 4px asosiy birlik (margin, padding, gap — 4px ning karraliklari).
- **Mobil tugma balandligi:** kamida 48px (tap target).
- **Input balandligi:** kamida 48px.

---

## 5. Burchaklar (Border Radius)

| Element | Radius |
|---|---|
| Input va Tugma | `12px` |
| Karta (Card) | `16px` |
| Pastki oyna (BottomSheet) | `24px` (yuqori burchaklar) |
| Pill / Chip | `9999px` (to'liq yumaloq) |

---

## 6. Soyalar

| Nomi | Qiymat |
|---|---|
| Yengil (sm) | `0 1px 2px rgba(15, 42, 58, 0.06)` |
| Karta (card) | `0 8px 24px rgba(15, 42, 58, 0.08)` |

---

## 7. Navigatsiya

- **Pastki navigatsiya (BottomNav):** 4 ta tab — Bosh sahifa, Shifokorlar, Qabullarim, Profil.
- Faol tab ikonkasi va matni primary rangda, qolganlar ikkilamchi matn rangida.
- Qabullarim tabida badge (faol qabullar soni) ko'rsatiladi.

---

## 8. Komponentlar

### Tugmalar (Button)
- Primary: to'liq primary fon, oq matn, 12px radius, 48px balandlik.
- Outline: oq fon, primary chegara va matn.
- Danger: xato qizil rangda.
- Yuklanmoqda holati: spinner + matn.
- Disabled holati: opacity 0.5, kursor taqiqlangan.

### Kartalar (Card)
- Oq fon, 16px radius, card soya, 1px chegara (#E3EAEE).
- Interactive kartalar hover da yengil ko'tarilish effekti.

### Avatar
- Shifokor surati yo'q.
- Bosh harfli doira: gradient fon (primary → heading), oq matn, 700 bold.

### Slot Chiplari (SlotChip)
- Oddiy: oq fon, chegara, heading rangli matn.
- Tanlangan: primary light fon, primary chegara, primary matn.

### Badge
- Success / Warning / Error / Info / Neutral variantlar.
- Pill shakl (9999px radius), kichik shrift, mos fon rangi.

### Dialog / BottomSheet
- Overlay: qora 50% shaffof.
- Pastdan siljib chiqadi, 24px yuqori burchak radius.
- Sarlavha + yopish tugmasi.
- Tasdiqlashda yopishqoq (sticky) asosiy tugma pastda.

### Toast
- Sahifaning yuqorisida paydo bo'ladi.
- Success / Error / Info variant.
- Avtomatik yopilib ketadi (3.5s).

### Input
- 48px balandlik, 12px radius, chegara.
- Focus holatida primary rangli chegara.
- Label va ikonka qo'llab-quvvatlanadi.

### Skeleton (Loading)
- Animatsiyali to'q-och gradient.
- Karta yoki ro'yxat elementiga mos o'lcham.

### EmptyState
- Markazlashtirilgan ikonka, sarlavha, tavsif, ixtiyoriy harakat tugmasi.

---

## 9. Sahifalar

### Bosh sahifa (HomeView)
- Salomlashish (ismli), shifoxona kartasi, tezkor bron CTA, yaqin qabul kartasi, xizmatlar ro'yxati.
- **Navbat placeholder:** "Jonli navbat — tez orada" kartasi (info rangi, ikonka).

### Shifokorlar (DoctorsView)
- Qidiruv inputi, mutaxassislik filter chiplari (gorizontal scroll), shifokorlar kartasi ro'yxati.
- Shifokor tanlanganda BottomSheet: sana tanlash (7 kun), bo'sh slotlar gridi, izoh inputi, tasdiqlash tugmasi.
- 409 Conflict bo'lsa: aniq xato xabari Toast orqali.

### Mening qabullarim (AppointmentsView)
- Filter tablar: Barchasi, Kutilmoqda, Tarix.
- Qabul kartasi: holat badge, sana/vaqt, shifokor ismi, mutaxassislik, xona.
- SCHEDULED qabulda: Ko'chirish va Bekor qilish tugmalari.
- Bo'sh holat: EmptyState + "Qabulga yozilish" tugmasi.

### Profil (ProfileView)
- Kirgan: avatar, ism, telefon, rol badge, til almashtirish, chiqish tugmasi.
- Mehmon: OTP orqali kirish formasi (telefon → SMS kod → tasdiqlash).

---

## 10. Holat Boshqaruvi

- **Loading:** Skeleton komponentlar ko'rsatiladi.
- **Empty:** EmptyState + harakat tugmasi.
- **Error:** Toast xabar (avtomatik yopiladi) yoki inline xato xabari.
- **409 Conflict:** Slotlar qayta yuklanadi, foydalanuvchiga aniq xabar beriladi.

---

## 11. Lokalizatsiya

- Hamma UI matnlari `locales/uz.json` va `locales/ru.json` orqali.
- Hardcode matn yo'q.
- `useLanguage()` hook va `t('kalit.nomi')` funksiya ishlatiladi.

