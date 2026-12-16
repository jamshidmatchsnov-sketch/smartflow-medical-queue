# SmartFlow — Ma'lumotlar Bazasi ER Diagrammasi va Hujjatlari

> SmartFlow v1.0 | PostgreSQL 16 | TypeORM

Ushbu hujjat SmartFlow tizimining ma'lumotlar bazasi arxitekturasi, ER-diagrammasi, barcha 19 ta jadvalning to'liq tuzilishi hamda muhim yaxlitlik cheklovlarini tavsiflaydi.

---

## 1. ER Diagramma (Mermaid)

```mermaid
erDiagram
    HOSPITALS ||--o{ USERS : "tegishli_xodimlar"
    HOSPITALS ||--o{ DOCTORS : "biriktirilgan_shifokorlar"
    HOSPITALS ||--o{ SERVICES : "korsatiladigan_xizmatlar"
    HOSPITALS ||--o{ APPOINTMENTS : "qabullar"
    HOSPITALS ||--o{ QUEUES : "kunlik_navbatlar"
    HOSPITALS ||--o{ MEDICAL_RECORDS : "tibbiy_yozuvlar"
    HOSPITALS ||--o{ AUDIT_LOGS : "audit_jurnali"

    USERS ||--o| DOCTORS : "shifokor_profili"
    USERS ||--o{ APPOINTMENTS : "bemor_qabullari"
    USERS ||--o{ QUEUE_TICKETS : "navbat_talonlari"
    USERS ||--o{ MEDICAL_RECORDS : "bemor_tarixi"
    USERS ||--o{ PRESCRIPTIONS : "retseptlar"
    USERS ||--o{ ALLERGIES : "allergiyalar"
    USERS ||--o{ NOTIFICATIONS : "bildirishnomalar"
    USERS ||--o{ AUDIT_LOGS : "amal_bajaruvchi"

    SPECIALTIES ||--o{ DOCTORS : "mutaxassislik"

    DOCTORS ||--o{ DOCTOR_SCHEDULE_TEMPLATES : "haftalik_jadval"
    DOCTORS ||--o{ DOCTOR_SCHEDULE_EXCEPTIONS : "istisnolar_va_tanaffuslar"
    DOCTORS ||--o{ APPOINTMENTS : "biriktirilgan_qabullar"
    DOCTORS ||--o{ QUEUES : "shifokor_navbati"
    DOCTORS ||--o{ MEDICAL_RECORDS : "yozgan_shifokor"
    DOCTORS ||--o{ PRESCRIPTIONS : "yozgan_retseptlar"

    SERVICES ||--o{ APPOINTMENTS : "xizmat_turi"

    APPOINTMENTS ||--o| QUEUE_TICKETS : "talon_birikishi"
    APPOINTMENTS ||--o| MEDICAL_RECORDS : "korik_natijasi"

    QUEUES ||--o{ QUEUE_TICKETS : "navbatdagi_talonlar"
    QUEUES ||--o{ QUEUE_EVENTS : "harakatlar_tarixi"

    QUEUE_TICKETS ||--o{ QUEUE_EVENTS : "talon_hodisalari"

    MEDICAL_RECORDS ||--o{ PRESCRIPTIONS : "tarkibiy_retseptlar"
    PRESCRIPTIONS ||--o{ PRESCRIPTION_AUDIT : "audit_tarixi"

    HOSPITALS {
        UUID id PK
        VARCHAR name
        TEXT address
        VARCHAR phone
        VARCHAR email
        BOOLEAN is_active
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    USERS {
        UUID id PK
        VARCHAR phone UK
        VARCHAR password_hash
        VARCHAR full_name
        user_role role
        user_status status
        UUID hospital_id FK
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    OTP_CODES {
        UUID id PK
        VARCHAR phone
        VARCHAR code_hash
        SMALLINT attempts
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ used_at
        TIMESTAMPTZ created_at
    }

    SPECIALTIES {
        UUID id PK
        VARCHAR name_uz
        VARCHAR name_ru
        BOOLEAN is_active
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    DOCTORS {
        UUID id PK
        UUID user_id FK,UK
        UUID specialty_id FK
        UUID hospital_id FK
        VARCHAR room_number
        TEXT bio_uz
        TEXT bio_ru
        SMALLINT experience_years
        BOOLEAN is_active
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    SERVICES {
        UUID id PK
        UUID hospital_id FK
        VARCHAR name_uz
        VARCHAR name_ru
        SMALLINT duration_minutes
        NUMERIC price
        BOOLEAN is_active
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    DOCTOR_SCHEDULE_TEMPLATES {
        UUID id PK
        UUID doctor_id FK
        day_of_week day_of_week
        TIME start_time
        TIME end_time
        SMALLINT slot_duration_minutes
        BOOLEAN is_active
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    DOCTOR_SCHEDULE_EXCEPTIONS {
        UUID id PK
        UUID doctor_id FK
        DATE exception_date
        schedule_exception_type exception_type
        TIME start_time
        TIME end_time
        TEXT reason
        TIMESTAMPTZ created_at
    }

    APPOINTMENTS {
        UUID id PK
        UUID hospital_id FK
        UUID patient_id FK
        UUID doctor_id FK
        UUID service_id FK
        appointment_type type
        appointment_status status
        TIMESTAMPTZ scheduled_start
        TIMESTAMPTZ scheduled_end
        TEXT notes
        TEXT cancel_reason
        UUID idempotency_key UK
        UUID created_by FK
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    QUEUES {
        UUID id PK
        UUID hospital_id FK
        UUID doctor_id FK
        DATE service_date
        queue_status status
        TIMESTAMPTZ paused_at
        TEXT paused_reason
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    QUEUE_TICKETS {
        UUID id PK
        UUID queue_id FK
        UUID appointment_id FK
        UUID patient_id FK
        SMALLINT position
        ticket_status status
        TIMESTAMPTZ called_at
        TIMESTAMPTZ checked_in_at
        TIMESTAMPTZ completed_at
        SMALLINT skip_count
        UUID idempotency_key UK
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    QUEUE_EVENTS {
        UUID id PK
        UUID queue_id FK
        UUID ticket_id FK
        UUID actor_id FK
        VARCHAR event_type
        SMALLINT old_position
        SMALLINT new_position
        VARCHAR old_status
        VARCHAR new_status
        JSONB payload
        TIMESTAMPTZ created_at
    }

    MEDICAL_RECORDS {
        UUID id PK
        UUID hospital_id FK
        UUID patient_id FK
        UUID doctor_id FK
        UUID appointment_id FK
        TEXT diagnosis
        TEXT clinical_notes
        TEXT recommendations
        DATE next_visit_date
        INT version
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    PRESCRIPTIONS {
        UUID id PK
        UUID medical_record_id FK
        UUID patient_id FK
        UUID doctor_id FK
        VARCHAR drug_name
        VARCHAR active_substance
        VARCHAR dosage
        VARCHAR form
        TEXT instructions
        SMALLINT duration_days
        prescription_status status
        INT version
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    PRESCRIPTION_AUDIT {
        UUID id PK
        UUID prescription_id FK
        UUID actor_id FK
        VARCHAR action
        INT version_before
        JSONB snapshot_before
        TIMESTAMPTZ created_at
    }

    ALLERGIES {
        UUID id PK
        UUID patient_id FK
        VARCHAR allergen
        allergy_severity severity
        TEXT reaction
        DATE noted_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    NOTIFICATIONS {
        UUID id PK
        UUID user_id FK
        VARCHAR type
        VARCHAR title_uz
        VARCHAR title_ru
        TEXT body_uz
        TEXT body_ru
        BOOLEAN is_read
        TIMESTAMPTZ read_at
        TIMESTAMPTZ created_at
    }

    OUTBOX_EVENTS {
        UUID id PK
        VARCHAR aggregate
        UUID aggregate_id
        VARCHAR event_type
        JSONB payload
        outbox_status status
        SMALLINT attempts
        TEXT last_error
        TIMESTAMPTZ process_after
        TIMESTAMPTZ processed_at
        TIMESTAMPTZ created_at
    }

    AUDIT_LOGS {
        UUID id PK
        UUID actor_id FK
        user_role actor_role
        VARCHAR action
        VARCHAR resource
        UUID resource_id
        UUID hospital_id FK
        INET ip_address
        TEXT user_agent
        UUID correlation_id
        TIMESTAMPTZ created_at
    }
```

---

## 2. Jadvallar Tavsifi (Data Dictionary)

### 2.1. `hospitals`
Shifoxona haqidagi umumiy ma'lumotlar.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Shifoxona takrorlanmas identifikatori |
| `name` | VARCHAR(200) | NOT NULL | Shifoxona rasmiy nomi |
| `address` | TEXT | NULLABLE | Shifoxona jismoniy manzili |
| `phone` | VARCHAR(30) | NULLABLE | Aloqa telefon raqami |
| `email` | VARCHAR(200) | NULLABLE | Rasmiy elektron pochta |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true | Shifoxona faollik holati |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yozuv yaratilgan vaqt (UTC) |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yozuv oxirgi yangilangan vaqt (UTC) |

### 2.2. `users`
Tizim foydalanuvchilari (bemorlar, shifokorlar, registratorlar, administratorlar).
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Foydalanuvchi identifikatori |
| `phone` | VARCHAR(20) | NOT NULL, UNIQUE | Telefon raqami (E.164, login kaliti) |
| `password_hash` | VARCHAR(255) | NULLABLE | Argon2id hash (xodimlar uchun; bemorlar OTP ishlatadi) |
| `full_name` | VARCHAR(150) | NOT NULL | F.I.Sh. |
| `role` | user_role | NOT NULL, DEFAULT 'PATIENT' | Rol: PATIENT, DOCTOR, REGISTRAR, ADMIN |
| `status` | user_status | NOT NULL, DEFAULT 'ACTIVE' | Holat: ACTIVE, INACTIVE, BLOCKED |
| `hospital_id` | UUID | FK -> hospitals(id), ON DELETE SET NULL | Biriktirilgan shifoxona |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Ro'yxatdan o'tgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Oxirgi yangilangan vaqt |

### 2.3. `otp_codes`
SMS orqali yuboriladigan bir martalik tasdiqlash kodlari.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | OTP yozuv identifikatori |
| `phone` | VARCHAR(20) | NOT NULL | Kod yuborilgan telefon raqam |
| `code_hash` | VARCHAR(255) | NOT NULL | Hashlangan 6 xonali OTP kodi |
| `attempts` | SMALLINT | NOT NULL, DEFAULT 0 | Noto'g'ri urinishlar soni (max 5) |
| `expires_at` | TIMESTAMPTZ | NOT NULL | Kod amal qilish muddati (300 soniya) |
| `used_at` | TIMESTAMPTZ | NULLABLE | Kod muvaffaqiyatli ishlatilgan vaqt |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Kod yaratilgan vaqt |

### 2.4. `specialties`
Tibbiy mutaxassisliklar katalogi.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Mutaxassislik identifikatori |
| `name_uz` | VARCHAR(100) | NOT NULL | Mutaxassislik nomi (o'zbekcha) |
| `name_ru` | VARCHAR(100) | NOT NULL | Mutaxassislik nomi (ruscha) |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true | Faollik holati |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.5. `doctors`
Shifokor profili va kasbiy ma'lumotlari.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Shifokor identifikatori |
| `user_id` | UUID | NOT NULL, UNIQUE, FK -> users(id) | Tegishli foydalanuvchi akkaunti |
| `specialty_id` | UUID | NOT NULL, FK -> specialties(id) | Shifokor mutaxassisligi |
| `hospital_id` | UUID | NOT NULL, FK -> hospitals(id) | Ishlaydigan shifoxonasi |
| `room_number` | VARCHAR(20) | NULLABLE | Xona / xona raqami |
| `bio_uz` | TEXT | NULLABLE | Qisqa ma'lumot / tarjimai hol (o'zbekcha) |
| `bio_ru` | TEXT | NULLABLE | Qisqa ma'lumot (ruscha) |
| `experience_years` | SMALLINT | DEFAULT 0 | Ish tajribasi (yillarda) |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true | Qabulga ochiqlik holati |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.6. `services`
Shifoxonada ko'rsatiladigan pullik va bepul tibbiy xizmatlar narxnomasi.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Xizmat identifikatori |
| `hospital_id` | UUID | NOT NULL, FK -> hospitals(id) | Shifoxona |
| `name_uz` | VARCHAR(200) | NOT NULL | Xizmat nomi (o'zbekcha) |
| `name_ru` | VARCHAR(200) | NOT NULL | Xizmat nomi (ruscha) |
| `duration_minutes` | SMALLINT | NOT NULL, DEFAULT 20 | Xizmat davomiyligi (daqiqa) |
| `price` | NUMERIC(12,2) | NULLABLE | Xizmat narxi (UZS) |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true | Faollik holati |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.7. `doctor_schedule_templates`
Shifokorlarning haftalik takrorlanuvchi ish grafigi shabloni.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Shablon identifikatori |
| `doctor_id` | UUID | NOT NULL, FK -> doctors(id) | Shifokor |
| `day_of_week` | day_of_week | NOT NULL | Hafta kuni (MONDAY..SUNDAY) |
| `start_time` | TIME | NOT NULL | Ish boshlanish vaqti (Asia/Tashkent) |
| `end_time` | TIME | NOT NULL | Ish tugash vaqti (Asia/Tashkent) |
| `slot_duration_minutes` | SMALLINT | NOT NULL, DEFAULT 20 | Bitta slot davomiyligi (daqiqa) |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true | Faollik |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.8. `doctor_schedule_exceptions`
Shifokor ish jadvalidagi aniq sanaga tegishli istisnolar (dam olish, tanaffus, maxsus soatlar).
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Istisno identifikatori |
| `doctor_id` | UUID | NOT NULL, FK -> doctors(id) | Shifokor |
| `exception_date` | DATE | NOT NULL | Istisno sanasi (YYYY-MM-DD) |
| `exception_type` | schedule_exception_type | NOT NULL | Turi: DAY_OFF, CUSTOM_HOURS, BREAK |
| `start_time` | TIME | NULLABLE | Istisno boshlanish vaqti (BREAK/CUSTOM_HOURS uchun) |
| `end_time` | TIME | NULLABLE | Istisno tugash vaqti |
| `reason` | TEXT | NULLABLE | Sababi (kasallik, tushlik tanaffusi va h.k.) |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |

### 2.9. `appointments`
Shifokor qabuliga oldindan yozilish (SCHEDULED) va jonli navbat qabullari (WALK_IN_QUEUE).
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Qabul identifikatori |
| `hospital_id` | UUID | NOT NULL, FK -> hospitals(id) | Shifoxona |
| `patient_id` | UUID | NOT NULL, FK -> users(id) | Bemor |
| `doctor_id` | UUID | NOT NULL, FK -> doctors(id) | Shifokor |
| `service_id` | UUID | NULLABLE, FK -> services(id) | Tanlangan xizmat |
| `type` | appointment_type | NOT NULL, DEFAULT 'SCHEDULED' | Turi: SCHEDULED, WALK_IN_QUEUE, FOLLOW_UP |
| `status` | appointment_status | NOT NULL, DEFAULT 'BOOKED' | Holat: BOOKED, WAITING, CALLED, IN_PROGRESS, COMPLETED, CANCELLED, RESCHEDULED |
| `scheduled_start` | TIMESTAMPTZ | NULLABLE | Qabul boshlanish vaqti (UTC) |
| `scheduled_end` | TIMESTAMPTZ | NULLABLE | Qabul tugash vaqti (UTC) |
| `notes` | TEXT | NULLABLE | Bemor yoki registrator izohi |
| `cancel_reason` | TEXT | NULLABLE | Bekor qilish sababi |
| `idempotency_key` | UUID | NULLABLE, UNIQUE | Takroriy so'rovlardan himoya kaliti |
| `created_by` | UUID | NULLABLE, FK -> users(id) | Qabulni ochgan shaxs |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.10. `queues`
Muayyan kunda shifokor huzurida ochiladigan jonli navbat sessiyasi.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Navbat sessiyasi identifikatori |
| `hospital_id` | UUID | NOT NULL, FK -> hospitals(id) | Shifoxona |
| `doctor_id` | UUID | NOT NULL, FK -> doctors(id) | Shifokor |
| `service_date` | DATE | NOT NULL | Navbat sanasi |
| `status` | queue_status | NOT NULL, DEFAULT 'ACTIVE' | Holat: ACTIVE, PAUSED, COMPLETED |
| `paused_at` | TIMESTAMPTZ | NULLABLE | Navbat to'xtatilgan vaqt |
| `paused_reason` | TEXT | NULLABLE | To'xtatish sababi (tanaffus, shoshilinch amaliyot) |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.11. `queue_tickets`
Jonli navbatdagi bemor taloni va uning joriy pozitsiyasi.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Talon identifikatori |
| `queue_id` | UUID | NOT NULL, FK -> queues(id) | Tegishli navbat |
| `appointment_id` | UUID | NULLABLE, FK -> appointments(id) | Bog'langan qabul (agar oldindan yozilgan bo'lsa) |
| `patient_id` | UUID | NOT NULL, FK -> users(id) | Bemor |
| `position` | SMALLINT | NOT NULL | Navbatdagi o'rni (tartib raqami) |
| `status` | ticket_status | NOT NULL, DEFAULT 'WAITING' | Holat: WAITING, CALLED, IN_PROGRESS, SKIPPED, COMPLETED, CANCELLED |
| `called_at` | TIMESTAMPTZ | NULLABLE | Shifokor chaqirgan vaqt (grace period boshlanishi) |
| `checked_in_at` | TIMESTAMPTZ | NULLABLE | Bemor kabinetga yetib kelgan vaqt |
| `completed_at` | TIMESTAMPTZ | NULLABLE | Qabul yakunlangan vaqt |
| `skip_count` | SMALLINT | NOT NULL, DEFAULT 0 | Kechikkanlik tufayli surilgan marta soni |
| `idempotency_key` | UUID | NULLABLE, UNIQUE | Idempotency kaliti |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.12. `queue_events`
Navbatdagi har bir o'zgarishning audit logi (chaqiruv, surilish, xizmat boshlanishi).
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Hodisa identifikatori |
| `queue_id` | UUID | NOT NULL, FK -> queues(id) | Navbat |
| `ticket_id` | UUID | NOT NULL, FK -> queue_tickets(id) | Talon |
| `actor_id` | UUID | NULLABLE, FK -> users(id) | Amalni bajargan shaxs (shifokor, tizim worker) |
| `event_type` | VARCHAR(50) | NOT NULL | Hodisa turi: CALLED, CHECKED_IN, SKIPPED, COMPLETED, PAUSED |
| `old_position` | SMALLINT | NULLABLE | O'zgarishdan oldingi pozitsiya |
| `new_position` | SMALLINT | NULLABLE | Yangi pozitsiya |
| `old_status` | VARCHAR(30) | NULLABLE | Oldingi holat |
| `new_status` | VARCHAR(30) | NULLABLE | Yangi holat |
| `payload` | JSONB | NULLABLE | Qo'shimcha parametrlar |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Hodisa yuz bergan vaqt |

### 2.13. `medical_records`
Bemorning elektron tibbiy kartasidagi ko'rik natijalari va tashxislar.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Yozuv identifikatori |
| `hospital_id` | UUID | NOT NULL, FK -> hospitals(id) | Shifoxona |
| `patient_id` | UUID | NOT NULL, FK -> users(id) | Bemor |
| `doctor_id` | UUID | NOT NULL, FK -> doctors(id) | Ko'rik o'tkazgan shifokor |
| `appointment_id` | UUID | NULLABLE, FK -> appointments(id) | Tegishli qabul |
| `diagnosis` | TEXT | NOT NULL | Qo'yilgan tashxis (ICD-10 yoki matn) |
| `clinical_notes` | TEXT | NULLABLE | Shifokorning klinik qaydlari va shikoyatlar |
| `recommendations` | TEXT | NULLABLE | Tavsiyalar, parhez, rejim |
| `next_visit_date` | DATE | NULLABLE | Keyingi ko'rik tavsiya etilgan sana |
| `version` | INT | NOT NULL, DEFAULT 1 | Optimistik qulflash versiyasi |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.14. `prescriptions`
Shifokor tomonidan bemorga yozilgan elektron dori retseptlari.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Retsept identifikatori |
| `medical_record_id` | UUID | NOT NULL, FK -> medical_records(id) | Bog'langan tibbiy yozuv |
| `patient_id` | UUID | NOT NULL, FK -> users(id) | Bemor |
| `doctor_id` | UUID | NOT NULL, FK -> doctors(id) | Retsept yozgan shifokor |
| `drug_name` | VARCHAR(200) | NOT NULL | Dori savdo nomi |
| `active_substance` | VARCHAR(200) | NULLABLE | Ta'sir etuvchi modda (INN) |
| `dosage` | VARCHAR(100) | NOT NULL | Dozasi (masalan: 500 mg) |
| `form` | VARCHAR(50) | NULLABLE | Dori shakli (tablets, sirop, ineksiya) |
| `instructions` | TEXT | NOT NULL | Qabul qilish tartibi (kuniga necha mahal, ovqatdan oldin/keyin) |
| `duration_days` | SMALLINT | NOT NULL | Qabul qilish muddati (kunlar) |
| `status` | prescription_status | NOT NULL, DEFAULT 'ACTIVE' | Holat: ACTIVE, COMPLETED, CANCELLED |
| `version` | INT | NOT NULL, DEFAULT 1 | Versiya raqami |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.15. `prescription_audit`
Retseptga kiritilgan har bir o'zgartirish yoki bekor qilishning audit jurnali.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Audit yozuv identifikatori |
| `prescription_id` | UUID | NOT NULL, FK -> prescriptions(id) | Retsept |
| `actor_id` | UUID | NOT NULL, FK -> users(id) | O'zgartirgan shifokor |
| `action` | VARCHAR(30) | NOT NULL | Amal: CREATED, UPDATED, CANCELLED |
| `version_before` | INT | NOT NULL | O'zgarishdan oldingi versiya |
| `snapshot_before` | JSONB | NOT NULL | O'zgarishdan oldingi retsept holati nusxasi |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | O'zgarish vaqti |

### 2.16. `allergies`
Bemorning dori va moddalarga bo'lgan allergiyalari (klinik xavfsizlik).
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Allergiya identifikatori |
| `patient_id` | UUID | NOT NULL, FK -> users(id) | Bemor |
| `allergen` | VARCHAR(150) | NOT NULL | Allergen nomi (masalan: Penitsillin) |
| `severity` | allergy_severity | NOT NULL, DEFAULT 'MODERATE' | Xavf darajasi: LOW, MODERATE, HIGH, LIFE_THREATENING |
| `reaction` | TEXT | NULLABLE | Reaksiya alomatlari (toshma, shish) |
| `noted_at` | DATE | NULLABLE | Aniqlangan sana |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yangilangan vaqt |

### 2.17. `notifications`
Foydalanuvchilarga yuboriladigan tizim ichidagi bildirishnomalar.
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Bildirishnoma identifikatori |
| `user_id` | UUID | NOT NULL, FK -> users(id) | Qabul qiluvchi foydalanuvchi |
| `type` | VARCHAR(50) | NOT NULL | Turi: APPOINTMENT_REMINDER, QUEUE_CALLED, QUEUE_SKIPPED |
| `title_uz` | VARCHAR(200) | NOT NULL | Sarlavha (o'zbekcha) |
| `title_ru` | VARCHAR(200) | NOT NULL | Sarlavha (ruscha) |
| `body_uz` | TEXT | NOT NULL | Matn (o'zbekcha) |
| `body_ru` | TEXT | NOT NULL | Matn (ruscha) |
| `is_read` | BOOLEAN | NOT NULL, DEFAULT false | O'qilganlik belgisi |
| `read_at` | TIMESTAMPTZ | NULLABLE | O'qilgan vaqt |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yuborilgan vaqt |

### 2.18. `outbox_events`
Transactional Outbox pattern uchun hodisalar jurnali (SMS, bildirishnomalar, asinxron vazifalar).
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Hodisa identifikatori |
| `aggregate` | VARCHAR(50) | NOT NULL | Agregat turi (masalan: Appointment, Queue) |
| `aggregate_id` | UUID | NOT NULL | Agregat ID |
| `event_type` | VARCHAR(80) | NOT NULL | Hodisa nomi (masalan: AppointmentBooked) |
| `payload` | JSONB | NOT NULL | Hodisa ma'lumotlari paketi |
| `status` | outbox_status | NOT NULL, DEFAULT 'PENDING' | Holat: PENDING, PROCESSING, DONE, FAILED |
| `attempts` | SMALLINT | NOT NULL, DEFAULT 0 | Qayta urinishlar soni |
| `last_error` | TEXT | NULLABLE | Oxirgi xato xabari |
| `process_after` | TIMESTAMPTZ | NULLABLE | Qayta ishlash rejalashtirilgan vaqt |
| `processed_at` | TIMESTAMPTZ | NULLABLE | Muvaffaqiyatli yakunlangan vaqt |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Yaratilgan vaqt |

### 2.19. `audit_logs`
Xavfsizlik va tibbiy maxfiylik audit jurnali (kim, qachon, qaysi resursda nima qildi).
| Ustun nomi | Ma'lumot turi | Cheklovlar | Vazifasi / Tavsifi |
|---|---|---|---|
| `id` | UUID | PRIMARY KEY, gen_random_uuid() | Audit yozuv identifikatori |
| `actor_id` | UUID | NULLABLE, FK -> users(id) | Amalni bajargan shaxs ID si |
| `actor_role` | user_role | NULLABLE | Ijrochining roli (ADMIN, REGISTRAR, DOCTOR, PATIENT) |
| `action` | VARCHAR(80) | NOT NULL | Bajarilgan amal (masalan: CREATE_APPOINTMENT_FOR_PATIENT, RESCHEDULE_APPOINTMENT) |
| `resource` | VARCHAR(80) | NOT NULL | Manba nomi (appointments, prescriptions) |
| `resource_id` | UUID | NULLABLE | Manbaning aniq ID si |
| `hospital_id` | UUID | NULLABLE, FK -> hospitals(id) | Shifoxona |
| `ip_address` | INET | NULLABLE | Mijozning IP manzili |
| `user_agent` | TEXT | NULLABLE | Brauzer / qurilma User-Agent ma'lumoti |
| `correlation_id` | UUID | NULLABLE | So'rovlar zanjirini bog'lovchi correlation ID |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Amal sodir bo'lgan vaqt |

---

## 3. Muhim Cheklovlar va Indekslar

1. **Jadval slot to'qnashuvi oldini olish:**
   - `uq_appointment_doctor_slot`: `UNIQUE(doctor_id, scheduled_start) WHERE status NOT IN ('CANCELLED','RESCHEDULED')`
2. **Navbat o'rni to'qnashuvsiz tartiblash:**
   - `uq_ticket_queue_position`: `UNIQUE (queue_id, position) DEFERRABLE INITIALLY DEFERRED`
3. **Bemorning bitta faol navbat o'rni:**
   - `uq_ticket_patient_active`: `UNIQUE (queue_id, patient_id) WHERE status IN ('WAITING','CALLED','IN_PROGRESS')`
4. **Idempotency kalitlari:**
   - `appointments.idempotency_key UNIQUE`
   - `queue_tickets.idempotency_key UNIQUE`
5. **Klinik audit yaxlitligi:**
   - `medical_records` va `prescriptions` uchun optimistik qulflash (`version`) va `prescription_audit` orqali to'liq audit jurnali yuritiladi.
