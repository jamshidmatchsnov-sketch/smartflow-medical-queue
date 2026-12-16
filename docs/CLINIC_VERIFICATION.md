# SmartFlow — Klinikalarni Tekshirish (Verifikatsiya) Chek-listi

> Ushbu hujjat `VerificationMethod` (`HUJJAT`, `TELEFON`, `JOYIDA`) va `SUPER_ADMIN` tomonidan klinikani `PENDING` dan `ACTIVE` holatga o'tkazish tartibini belgilaydi.

## 1. Tekshiruv Usullari (`VerificationMethod`)

- **`HUJJAT`** — Klinika admini onlayn ariza orqali STIR, yuridik hujjat (tibbiy faoliyat litsenziyasi: PDF/JPG/PNG, <=10 MB) yuklaganida avtomatik va qo'lda tekshiruv.
- **`TELEFON`** — Klinika rahbariyati/admini bilan rasmiy aloqa raqami orqali bog'lanib tasdiqlash.
- **`JOYIDA`** — `SUPER_ADMIN` klinikaga jismonan borib, hujjatlarni ko'zdan kechirib, tizimda ro'yxatdan o'tkazishi (`created_by_super_admin = true`, holati darhol `ACTIVE`).

## 2. Avtomatik Tekshiruvlar (Ariza paytida)

1. Faylning haqiqiy turi (magic bytes / ichki belgi bo'yicha: PDF `%PDF-`, PNG `\x89PNG`, JPEG `\xFF\xD8\xFF`).
2. Fayl hajmi `<= 10 MB`.
3. STIR (9 ta raqam) va telefon raqami (`+998XXXXXXXXX`) formati.
4. Takroriy STIR, takroriy telefon raqami yoki takroriy fayl SHA-256 xeshi yo'qligi (`uq_hospitals_stir`, `uq_hospitals_doc_hash`).

## 3. Qo'lda Tekshirish Chek-listi (`SUPER_ADMIN` panelida)

Tasdiqlash tugmasi faqat quyidagi **barcha** bandlar belgilanganda faollashadi:

- [ ] **STIR mosligi:** Kiritilgan STIR yuridik hujjatdagi STIR bilan bir xil.
- [ ] **Klinika nomi:** Ariza nomi litsenziyadagi yuridik nomga mos.
- [ ] **Litsenziya haqiqiyligi:** Tibbiy faoliyat litsenziyasi amalda va o'qilishi aniq.
- [ ] **Litsenziya muddati:** `license_expires_at` joriy sanadan katta.
- [ ] **Aloqa va manzil:** Telefon raqami va manzil tasdiqlandi.

## 4. Litsenziya Muddati Nazorati

- Litsenziya amal qilish muddatiga **30 kun** qolsa, `HOSPITAL_ADMIN` va `SUPER_ADMIN` ga eslatma yuboriladi.
- Litsenziya muddati tugasa, klinika avtomatik **`SUSPENDED`** holatiga o'tadi va bemorlar qidiruvidan chiqariladi.
- Tekshiruvchi (`verified_by_id`), tekshiruv vaqti (`verified_at`) va holat o'zgarishlari `audit_logs` ga yoziladi.

