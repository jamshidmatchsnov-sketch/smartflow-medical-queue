import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitSchema1700000000000 implements MigrationInterface {
  name = 'InitSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ─── ENUMS ────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TYPE user_role AS ENUM ('PATIENT','DOCTOR','REGISTRAR','ADMIN')
    `);
    await queryRunner.query(`
      CREATE TYPE user_status AS ENUM ('ACTIVE','INACTIVE','BLOCKED')
    `);
    await queryRunner.query(`
      CREATE TYPE appointment_type AS ENUM ('SCHEDULED','WALK_IN_QUEUE','FOLLOW_UP')
    `);
    await queryRunner.query(`
      CREATE TYPE appointment_status AS ENUM (
        'BOOKED','WAITING','CALLED','IN_PROGRESS',
        'SKIPPED','COMPLETED','CANCELLED','RESCHEDULED'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE queue_status AS ENUM ('ACTIVE','PAUSED','COMPLETED')
    `);
    await queryRunner.query(`
      CREATE TYPE ticket_status AS ENUM (
        'WAITING','CALLED','IN_PROGRESS','SKIPPED','COMPLETED','CANCELLED'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE outbox_status AS ENUM ('PENDING','PROCESSING','DONE','FAILED')
    `);

    // ─── HOSPITALS ────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE hospitals (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name        VARCHAR(200) NOT NULL,
        address     TEXT,
        phone       VARCHAR(30),
        email       VARCHAR(200),
        is_active   BOOLEAN NOT NULL DEFAULT TRUE,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // ─── USERS ────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE users (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        phone          VARCHAR(20) NOT NULL,
        password_hash  VARCHAR(255),
        full_name      VARCHAR(200) NOT NULL,
        role           user_role NOT NULL DEFAULT 'PATIENT',
        status         user_status NOT NULL DEFAULT 'ACTIVE',
        hospital_id    UUID REFERENCES hospitals(id) ON DELETE SET NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_users_phone UNIQUE (phone)
      )
    `);

    // ─── OTP CODES ────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE otp_codes (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        phone        VARCHAR(20) NOT NULL,
        code_hash    VARCHAR(255) NOT NULL,
        attempts     SMALLINT NOT NULL DEFAULT 0,
        expires_at   TIMESTAMPTZ NOT NULL,
        used_at      TIMESTAMPTZ,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_otp_phone_expires ON otp_codes(phone, expires_at)
    `);

    // ─── SPECIALTIES ──────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE specialties (
        id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name_uz    VARCHAR(200) NOT NULL,
        name_ru    VARCHAR(200) NOT NULL,
        is_active  BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // ─── DOCTORS ──────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE doctors (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        specialty_id  UUID NOT NULL REFERENCES specialties(id) ON DELETE RESTRICT,
        hospital_id   UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        room_number   VARCHAR(20),
        bio_uz        TEXT,
        bio_ru        TEXT,
        experience_years SMALLINT DEFAULT 0,
        is_active     BOOLEAN NOT NULL DEFAULT TRUE,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_doctor_user UNIQUE (user_id)
      )
    `);

    // ─── SERVICES ─────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE services (
        id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        hospital_id        UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
        name_uz            VARCHAR(200) NOT NULL,
        name_ru            VARCHAR(200) NOT NULL,
        duration_minutes   SMALLINT NOT NULL DEFAULT 20,
        price              NUMERIC(12,2),
        is_active          BOOLEAN NOT NULL DEFAULT TRUE,
        created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // ─── DOCTOR SCHEDULES ─────────────────────────────────────
    // Haftalik template (day_of_week) + aniq istisnolar (work_date)
    await queryRunner.query(`
      CREATE TYPE day_of_week AS ENUM (
        'MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY'
      )
    `);
    await queryRunner.query(`
      CREATE TABLE doctor_schedule_templates (
        id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        doctor_id             UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
        day_of_week           day_of_week NOT NULL,
        start_time            TIME NOT NULL,
        end_time              TIME NOT NULL,
        slot_duration_minutes SMALLINT NOT NULL DEFAULT 20,
        is_active             BOOLEAN NOT NULL DEFAULT TRUE,
        created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_doctor_day UNIQUE (doctor_id, day_of_week)
      )
    `);
    await queryRunner.query(`
      CREATE TYPE schedule_exception_type AS ENUM ('DAY_OFF','CUSTOM_HOURS','BREAK')
    `);
    await queryRunner.query(`
      CREATE TABLE doctor_schedule_exceptions (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        doctor_id      UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
        exception_date DATE NOT NULL,
        exception_type schedule_exception_type NOT NULL,
        start_time     TIME,
        end_time       TIME,
        reason         TEXT,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_schedule_exc_doctor_date
        ON doctor_schedule_exceptions(doctor_id, exception_date)
    `);

    // ─── APPOINTMENTS ─────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE appointments (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        hospital_id     UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        patient_id      UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        doctor_id       UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
        service_id      UUID REFERENCES services(id) ON DELETE SET NULL,
        type            appointment_type NOT NULL DEFAULT 'SCHEDULED',
        status          appointment_status NOT NULL DEFAULT 'BOOKED',
        scheduled_start TIMESTAMPTZ,
        scheduled_end   TIMESTAMPTZ,
        notes           TEXT,
        cancel_reason   TEXT,
        idempotency_key UUID,
        created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_appointment_idempotency UNIQUE (idempotency_key)
      )
    `);
    // DB-level: bir shifokor uchun bir vaqtda ikki tasdiq. status=BOOKED/WAITING/CALLED/IN_PROGRESS
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_appointment_doctor_slot
        ON appointments (doctor_id, scheduled_start)
        WHERE status NOT IN ('CANCELLED','RESCHEDULED')
    `);
    await queryRunner.query(`
      CREATE INDEX idx_appointments_patient ON appointments(patient_id, status)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_appointments_doctor_date ON appointments(doctor_id, scheduled_start)
    `);

    // ─── QUEUES ───────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE queues (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        hospital_id   UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        doctor_id     UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
        service_date  DATE NOT NULL,
        status        queue_status NOT NULL DEFAULT 'ACTIVE',
        paused_at     TIMESTAMPTZ,
        paused_reason TEXT,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_queue_doctor_date UNIQUE (doctor_id, service_date)
      )
    `);

    // ─── QUEUE TICKETS ────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE queue_tickets (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        queue_id        UUID NOT NULL REFERENCES queues(id) ON DELETE RESTRICT,
        appointment_id  UUID REFERENCES appointments(id) ON DELETE SET NULL,
        patient_id      UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        position        SMALLINT NOT NULL,
        status          ticket_status NOT NULL DEFAULT 'WAITING',
        called_at       TIMESTAMPTZ,
        checked_in_at   TIMESTAMPTZ,
        completed_at    TIMESTAMPTZ,
        skip_count      SMALLINT NOT NULL DEFAULT 0,
        idempotency_key UUID,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_ticket_idempotency UNIQUE (idempotency_key),
        CONSTRAINT uq_ticket_queue_position
          UNIQUE (queue_id, position) DEFERRABLE INITIALLY DEFERRED
      )
    `);
    // Bir queue'da bir bemor uchun faqat bitta faol ticket
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_ticket_patient_active
        ON queue_tickets (queue_id, patient_id)
        WHERE status IN ('WAITING','CALLED','IN_PROGRESS')
    `);

    // ─── QUEUE EVENTS (immutable audit) ───────────────────────
    await queryRunner.query(`
      CREATE TABLE queue_events (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        queue_id     UUID NOT NULL REFERENCES queues(id) ON DELETE RESTRICT,
        ticket_id    UUID REFERENCES queue_tickets(id) ON DELETE SET NULL,
        actor_id     UUID REFERENCES users(id) ON DELETE SET NULL,
        event_type   VARCHAR(50) NOT NULL,
        old_position SMALLINT,
        new_position SMALLINT,
        old_status   VARCHAR(30),
        new_status   VARCHAR(30),
        payload      JSONB,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_queue_events_queue ON queue_events(queue_id, created_at)
    `);

    // ─── MEDICAL RECORDS ──────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE medical_records (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        hospital_id     UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        patient_id      UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        doctor_id       UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
        appointment_id  UUID REFERENCES appointments(id) ON DELETE SET NULL,
        diagnosis       TEXT,
        clinical_notes  TEXT,
        recommendations TEXT,
        next_visit_date DATE,
        version         INT NOT NULL DEFAULT 1,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // ─── PRESCRIPTIONS ────────────────────────────────────────
    await queryRunner.query(`
      CREATE TYPE prescription_status AS ENUM ('ACTIVE','COMPLETED','CANCELLED')
    `);
    await queryRunner.query(`
      CREATE TABLE prescriptions (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        medical_record_id UUID NOT NULL REFERENCES medical_records(id) ON DELETE RESTRICT,
        patient_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        doctor_id        UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
        drug_name        VARCHAR(300) NOT NULL,
        active_substance VARCHAR(300),
        dosage           VARCHAR(100),
        form             VARCHAR(100),
        instructions     TEXT,
        duration_days    SMALLINT,
        status           prescription_status NOT NULL DEFAULT 'ACTIVE',
        version          INT NOT NULL DEFAULT 1,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // ─── PRESCRIPTION AUDIT ───────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE prescription_audit (
        id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        prescription_id   UUID NOT NULL REFERENCES prescriptions(id) ON DELETE RESTRICT,
        actor_id          UUID REFERENCES users(id) ON DELETE SET NULL,
        action            VARCHAR(30) NOT NULL,
        version_before    INT,
        snapshot_before   JSONB,
        created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // ─── ALLERGIES ────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TYPE allergy_severity AS ENUM ('MILD','MODERATE','SEVERE')
    `);
    await queryRunner.query(`
      CREATE TABLE allergies (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        patient_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        allergen    VARCHAR(300) NOT NULL,
        severity    allergy_severity,
        reaction    TEXT,
        noted_at    DATE,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // ─── NOTIFICATIONS ────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE notifications (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type        VARCHAR(60) NOT NULL,
        title_uz    VARCHAR(300),
        title_ru    VARCHAR(300),
        body_uz     TEXT,
        body_ru     TEXT,
        is_read     BOOLEAN NOT NULL DEFAULT FALSE,
        read_at     TIMESTAMPTZ,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC)
    `);

    // ─── OUTBOX EVENTS (transactional outbox pattern) ─────────
    await queryRunner.query(`
      CREATE TABLE outbox_events (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        aggregate    VARCHAR(60) NOT NULL,
        aggregate_id UUID NOT NULL,
        event_type   VARCHAR(80) NOT NULL,
        payload      JSONB NOT NULL,
        status       outbox_status NOT NULL DEFAULT 'PENDING',
        attempts     SMALLINT NOT NULL DEFAULT 0,
        last_error   TEXT,
        process_after TIMESTAMPTZ NOT NULL DEFAULT now(),
        processed_at TIMESTAMPTZ,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_outbox_pending
        ON outbox_events(status, process_after)
        WHERE status IN ('PENDING','FAILED')
    `);

    // ─── AUDIT LOGS ───────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE audit_logs (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_id       UUID REFERENCES users(id) ON DELETE SET NULL,
        actor_role     user_role,
        action         VARCHAR(80) NOT NULL,
        resource       VARCHAR(80) NOT NULL,
        resource_id    UUID,
        hospital_id    UUID REFERENCES hospitals(id) ON DELETE SET NULL,
        ip_address     INET,
        user_agent     TEXT,
        correlation_id UUID,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_audit_actor ON audit_logs(actor_id, created_at DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_audit_resource ON audit_logs(resource, resource_id, created_at DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS audit_logs CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS outbox_events CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS notifications CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS allergies CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS prescription_audit CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS prescriptions CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS medical_records CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS queue_events CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS queue_tickets CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS queues CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS appointments CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS doctor_schedule_exceptions CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS doctor_schedule_templates CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS services CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS doctors CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS specialties CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS otp_codes CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS users CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS hospitals CASCADE`);
    await queryRunner.query(`
      DROP TYPE IF EXISTS outbox_status, allergy_severity, prescription_status,
      ticket_status, queue_status, appointment_status, appointment_type,
      schedule_exception_type, day_of_week, user_status, user_role CASCADE
    `);
  }
}
