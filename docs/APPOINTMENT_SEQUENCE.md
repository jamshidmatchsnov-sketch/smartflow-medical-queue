# Qabulga Yozilish (Appointment Booking) Jarayoni — Sequence Diagrammasi

Ushbu hujjat SmartFlow tizimida qabulga yozilish (`POST /api/v1/appointments`) jarayonining ketma-ketlik diagrammasi, tranzaksiya izolyatsiyasi darajasi, konkurentlikka qarshi qulflash mexanizmlari va 409 Conflict holatlari qayta ishlanishini tavsiflaydi.

---

## 1. Sequence Diagramma (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    actor Patient as Bemor (Mijoz / Mobil Ilova)
    participant API as NestJS API (AppointmentsController & Service)
    participant Guard as Auth & Roles & Validation Guards
    participant Tx as Tranzaksiya (SERIALIZABLE)
    participant DB as PostgreSQL 16 (smartflow_db)

    Patient->>API: POST /api/v1/appointments (doctorId, scheduledStart, scheduledEnd, Idempotency-Key)
    activate API

    API->>Guard: JWT token va DTO tekshiruvi
    activate Guard
    Guard-->>API: Tasdiqlandi (User: PATIENT, DTO valid)
    deactivate Guard

    API->>API: Idempotency-Key keshini tekshirish (agar avval bajarilgan bo'lsa)
    alt Idempotent takroriy so'rov mavjud
        API-->>Patient: 200 OK (Keshdagi mavjud qabul ma'lumoti)
    end

    API->>Tx: Tranzaksiyani boshlash (queryRunner.startTransaction('SERIALIZABLE'))
    activate Tx

    Tx->>DB: Shifokor jadvali va istisnolarini tekshirish (WORKING vs BREAK/DAY_OFF)
    DB-->>Tx: Shifokor ish vaqti tasdiqlandi

    Tx->>DB: SELECT ... FOR UPDATE (Slot to'qnashuvini tekshirish)<br/>doctor_id = :id AND status NOT IN ('CANCELLED', 'RESCHEDULED')<br/>AND (scheduled_start, scheduled_end) OVERLAPS (:start, :end)
    activate DB
    DB-->>Tx: Natija: Mavjud yozuvlar ro'yxati
    deactivate DB

    alt Slot band (Overlapping qabul topildi)
        Tx->>DB: ROLLBACK TRANSACTION
        Tx-->>API: ConflictException("Tanlangan vaqt oralig'i allaqachon band")
        API-->>Patient: 409 Conflict (Slot band)
    else Slot bo'sh (To'qnashuv yo'q)
        Tx->>DB: INSERT INTO appointments (id, hospital_id, doctor_id, patient_id, scheduled_start, scheduled_end, status='SCHEDULED')
        activate DB
        
        alt PostgreSQL SERIALIZABLE / Konkurentlik xatosi (40001, 40P01, 23505)
            DB-->>Tx: 40001 (serialization_failure) yoki 23505 (unique_violation)
            deactivate DB
            Tx->>DB: ROLLBACK TRANSACTION
            Note over Tx,API: Tranzaksiya 1-2 marta qayta uriniladi (retry mechanism)
            alt Qayta urinishlar ham to'qnashuv bilan tugasa
                Tx-->>API: ConflictException("Konkurent so'rov tufayli qabul band qilindi")
                API-->>Patient: 409 Conflict (Slot parallel so'rov tomonidan band qilindi)
            end
        else Muvaffaqiyatli saqlash
            DB-->>Tx: INSERT muvaffaqiyatli bajarildi
            Tx->>DB: COMMIT TRANSACTION
            Tx-->>API: Yangi yaratilgan Appointment obyekti
            deactivate Tx
            API-->>Patient: 201 Created (Appointment JSON)
        end
    end
    deactivate API
```

---

## 2. Jarayonning Muhim Xususiyatlari

1. **Izolyatsiya darajasi (SERIALIZABLE):**
   - Navbat va bronlash to'qnashuvlarini oldini olish maqsadida `AppointmentsService.create` va `AppointmentsService.reschedule` operatsiyalari PostgreSQL ning eng yuqori `SERIALIZABLE` izolyatsiya darajasida ishlaydi.

2. **Pessimistik bloklash (`pessimistic_write`):**
   - Slot tekshiruvi vaqtida `SELECT ... FOR UPDATE` orqali bir xil shifokorning ayni vaqtdagi slotlari bloklanadi, bu esa poyga holatini (race condition) bartaraf qiladi.

3. **Xatolik kodlari va 409 Conflict:**
   - Agar slot allaqachon mavjud bo'lsa, `ConflictException` (HTTP 409) qaytariladi.
   - Parallel kelgan so'rovlarda PostgreSQL `40001` (*serialization_failure*), `40P01` (*deadlock_detected*) yoki `23505` (*unique_violation*) xatolarini yuzaga keltirsa, servis ularni ushlaydi va mijozga tushunarli HTTP 409 holatini qaytaradi.

4. **Idempotentlik:**
   - `Idempotency-Key` sarlavhasi (header) orqali takroriy tarmoq xatolarida bitta buyurtma ikki marta yaratilishi oldi olinadi.

