import { MigrationInterface, QueryRunner } from 'typeorm';

export class SecurityRlsAndVerification1700000000003 implements MigrationInterface {
  name = 'SecurityRlsAndVerification1700000000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. VerificationMethod enumini docs/CLINIC_VERIFICATION.md ga moslash
    await queryRunner.query(`ALTER TABLE hospitals ALTER COLUMN verification_method DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE hospitals ALTER COLUMN verification_method TYPE TEXT USING verification_method::TEXT`);
    await queryRunner.query(`DROP TYPE verification_method`);
    await queryRunner.query(`CREATE TYPE verification_method AS ENUM ('HUJJAT','TELEFON','JOYIDA')`);
    await queryRunner.query(`
      UPDATE hospitals
      SET verification_method = CASE
        WHEN verification_method IN ('ON_SITE', 'JOYIDA') THEN 'JOYIDA'
        WHEN verification_method = 'TELEFON' THEN 'TELEFON'
        ELSE 'HUJJAT'
      END
    `);
    await queryRunner.query(`ALTER TABLE hospitals ALTER COLUMN verification_method TYPE verification_method USING verification_method::verification_method`);
    await queryRunner.query(`ALTER TABLE hospitals ALTER COLUMN verification_method SET DEFAULT 'HUJJAT'::verification_method`);

    // 2. RLS sessiya konteksti yordamchi funksiyalari
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS uuid
      LANGUAGE sql STABLE AS $$
        SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
      $$;
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION app_current_role() RETURNS text
      LANGUAGE sql STABLE AS $$
        SELECT CASE
          WHEN current_user = 'smartflow' THEN 'SUPER_ADMIN'
          ELSE COALESCE(NULLIF(current_setting('app.current_role', true), ''), 'NONE')
        END;
      $$;
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION app_current_hospital_id() RETURNS uuid
      LANGUAGE sql STABLE AS $$
        SELECT NULLIF(current_setting('app.current_hospital_id', true), '')::uuid;
      $$;
    `);

    // 3. Cheklangan SECURITY DEFINER funksiyalar (Auth, OTP, VerificationToken, Queue public stats, Worker)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_user_for_login(p_phone text)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        password_hash varchar,
        full_name varchar,
        role user_role,
        status user_status,
        hospital_id uuid,
        must_change_password boolean
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.phone, u.password_hash, u.full_name, u.role, u.status, u.hospital_id, u.must_change_password
        FROM users u
        WHERE u.phone = p_phone
        LIMIT 1;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_user_for_jwt(p_user_id uuid)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        full_name varchar,
        role user_role,
        status user_status,
        hospital_id uuid,
        telegram_id varchar,
        consent_accepted_at timestamptz,
        must_change_password boolean,
        created_at timestamptz,
        updated_at timestamptz
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.phone, u.full_name, u.role, u.status, u.hospital_id,
               u.telegram_id, u.consent_accepted_at, u.must_change_password, u.created_at, u.updated_at
        FROM users u
        WHERE u.id = p_user_id
        LIMIT 1;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_user_by_phone(p_phone text)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        full_name varchar,
        role user_role,
        status user_status,
        hospital_id uuid,
        telegram_id varchar,
        consent_accepted_at timestamptz,
        must_change_password boolean,
        created_at timestamptz,
        updated_at timestamptz
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.phone, u.full_name, u.role, u.status, u.hospital_id,
               u.telegram_id, u.consent_accepted_at, u.must_change_password, u.created_at, u.updated_at
        FROM users u
        WHERE u.phone = p_phone
        LIMIT 1;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_user_by_telegram(p_telegram_id text)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        full_name varchar,
        role user_role,
        status user_status,
        hospital_id uuid,
        telegram_id varchar
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.phone, u.full_name, u.role, u.status, u.hospital_id, u.telegram_id
        FROM users u
        WHERE u.telegram_id = p_telegram_id
        LIMIT 1;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_create_patient(
        p_phone text,
        p_full_name text,
        p_password_hash text DEFAULT NULL,
        p_consent_accepted_at timestamptz DEFAULT NULL
      )
      RETURNS TABLE (
        id uuid,
        phone varchar,
        full_name varchar,
        role user_role,
        status user_status,
        hospital_id uuid,
        telegram_id varchar,
        consent_accepted_at timestamptz,
        must_change_password boolean,
        created_at timestamptz,
        updated_at timestamptz
      )
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        RETURN QUERY
        INSERT INTO users (phone, full_name, password_hash, role, status, consent_accepted_at)
        VALUES (p_phone, p_full_name, p_password_hash, 'PATIENT'::user_role, 'ACTIVE'::user_status, p_consent_accepted_at)
        RETURNING users.id, users.phone, users.full_name, users.role, users.status, users.hospital_id,
                  users.telegram_id, users.consent_accepted_at, users.must_change_password, users.created_at, users.updated_at;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_update_user_verification(
        p_user_id uuid,
        p_telegram_id text DEFAULT NULL,
        p_consent_accepted_at timestamptz DEFAULT NULL
      ) RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        UPDATE users
        SET telegram_id = COALESCE(p_telegram_id, telegram_id),
            consent_accepted_at = COALESCE(consent_accepted_at, p_consent_accepted_at),
            updated_at = now()
        WHERE id = p_user_id;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_otp_count_recent(p_phone text, p_since timestamptz)
      RETURNS int
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT COUNT(*)::int FROM otp_codes WHERE phone = p_phone AND created_at > p_since;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_otp_create(p_phone text, p_code_hash text, p_expires_at timestamptz)
      RETURNS uuid
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE v_id uuid;
      BEGIN
        DELETE FROM otp_codes WHERE phone = p_phone AND used_at IS NULL;
        INSERT INTO otp_codes (phone, code_hash, attempts, expires_at)
        VALUES (p_phone, p_code_hash, 0, p_expires_at)
        RETURNING id INTO v_id;
        RETURN v_id;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_otp_verify_and_consume(p_phone text, p_code_hash text, p_max_attempts int)
      RETURNS TABLE (status text, attempts_left int)
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE
        v_rec otp_codes%ROWTYPE;
      BEGIN
        SELECT * INTO v_rec
        FROM otp_codes
        WHERE phone = p_phone AND expires_at > now()
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE;

        IF NOT FOUND THEN
          RETURN QUERY SELECT 'NOT_FOUND'::text, 0;
          RETURN;
        END IF;

        IF v_rec.used_at IS NOT NULL THEN
          RETURN QUERY SELECT 'USED'::text, 0;
          RETURN;
        END IF;

        IF v_rec.attempts >= p_max_attempts THEN
          RETURN QUERY SELECT 'MAX_ATTEMPTS'::text, 0;
          RETURN;
        END IF;

        IF v_rec.code_hash <> p_code_hash THEN
          UPDATE otp_codes SET attempts = attempts + 1 WHERE id = v_rec.id;
          RETURN QUERY SELECT 'INVALID'::text, GREATEST(0, p_max_attempts - (v_rec.attempts + 1));
          RETURN;
        END IF;

        UPDATE otp_codes SET used_at = now() WHERE id = v_rec.id;
        RETURN QUERY SELECT 'VERIFIED'::text, p_max_attempts - v_rec.attempts;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_count_recent(p_ip text, p_phone text, p_since timestamptz)
      RETURNS TABLE (ip_count int, phone_count int)
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT
          CASE WHEN p_ip IS NULL THEN 0 ELSE (SELECT COUNT(*)::int FROM verification_tokens WHERE ip_address = p_ip AND created_at > p_since) END,
          CASE WHEN p_phone IS NULL THEN 0 ELSE (SELECT COUNT(*)::int FROM verification_tokens WHERE phone = p_phone AND created_at > p_since) END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_create(
        p_token_hash text,
        p_phone text,
        p_ip text,
        p_consent_at timestamptz,
        p_expires_at timestamptz
      ) RETURNS uuid
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE v_id uuid;
      BEGIN
        INSERT INTO verification_tokens (token_hash, phone, status, ip_address, consent_accepted_at, expires_at)
        VALUES (p_token_hash, p_phone, 'PENDING'::verification_status, p_ip, p_consent_at, p_expires_at)
        RETURNING id INTO v_id;
        RETURN v_id;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_get_by_hash(p_token_hash text)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        telegram_user_id varchar,
        status verification_status,
        consent_accepted_at timestamptz,
        expires_at timestamptz,
        used_at timestamptz,
        created_at timestamptz
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT vt.id, vt.phone, vt.telegram_user_id, vt.status, vt.consent_accepted_at,
               vt.expires_at, vt.used_at, vt.created_at
        FROM verification_tokens vt
        WHERE vt.token_hash = p_token_hash
        LIMIT 1;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_attach_telegram(p_token_hash text, p_telegram_user_id text)
      RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        UPDATE verification_tokens
        SET telegram_user_id = p_telegram_user_id, updated_at = now()
        WHERE token_hash = p_token_hash;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_mark_verified_by_tg(p_telegram_user_id text, p_phone text)
      RETURNS boolean
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE v_id uuid;
      BEGIN
        SELECT id INTO v_id
        FROM verification_tokens
        WHERE telegram_user_id = p_telegram_user_id
          AND status = 'PENDING'::verification_status
          AND expires_at > now()
        ORDER BY created_at DESC
        LIMIT 1;

        IF v_id IS NULL THEN
          RETURN false;
        END IF;

        UPDATE verification_tokens
        SET phone = p_phone, status = 'VERIFIED'::verification_status, updated_at = now()
        WHERE id = v_id;
        RETURN true;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_mark_status(p_id uuid, p_status text, p_used_at timestamptz DEFAULT NULL)
      RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        UPDATE verification_tokens
        SET status = p_status::verification_status,
            used_at = COALESCE(p_used_at, used_at),
            updated_at = now()
        WHERE id = p_id;
      END;
      $$;
    `);

    // Bemorlar uchun PII siz navbat statistikasi (boshqa bemorning qatorini ko'rsatmasdan)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_queue_public_stats(p_queue_id uuid)
      RETURNS TABLE (
        current_ticket_id uuid,
        current_position smallint,
        current_status text,
        current_called_at timestamptz,
        current_checked_in_at timestamptz,
        waiting_positions smallint[],
        completed_count int
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        WITH active_cur AS (
          SELECT id, position, status::text AS status, called_at, checked_in_at
          FROM queue_tickets
          WHERE queue_id = p_queue_id AND status IN ('IN_PROGRESS', 'CALLED')
          ORDER BY CASE WHEN status = 'IN_PROGRESS' THEN 0 ELSE 1 END, position ASC
          LIMIT 1
        )
        SELECT
          (SELECT id FROM active_cur),
          (SELECT position FROM active_cur),
          (SELECT status FROM active_cur),
          (SELECT called_at FROM active_cur),
          (SELECT checked_in_at FROM active_cur),
          COALESCE(
            ARRAY(
              SELECT position FROM queue_tickets
              WHERE queue_id = p_queue_id AND status = 'WAITING' AND position > 0
              ORDER BY position ASC
            ),
            ARRAY[]::smallint[]
          ),
          (SELECT COUNT(*)::int FROM queue_tickets WHERE queue_id = p_queue_id AND status = 'COMPLETED');
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION ensure_doctor_queue(p_doctor_id uuid, p_service_date date)
      RETURNS uuid
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE
        v_hospital_id uuid;
        v_queue_id uuid;
      BEGIN
        SELECT hospital_id INTO v_hospital_id FROM doctors WHERE id = p_doctor_id AND is_active = true;
        IF v_hospital_id IS NULL THEN
          RETURN NULL;
        END IF;

        INSERT INTO queues (hospital_id, doctor_id, service_date, status)
        VALUES (v_hospital_id, p_doctor_id, p_service_date, 'ACTIVE')
        ON CONFLICT (doctor_id, service_date) DO NOTHING;

        SELECT id INTO v_queue_id FROM queues WHERE doctor_id = p_doctor_id AND service_date = p_service_date;
        RETURN v_queue_id;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_active_hospital_ids_for_worker()
      RETURNS TABLE (id uuid)
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT h.id FROM hospitals h WHERE h.status = 'ACTIVE'::hospital_status ORDER BY h.created_at ASC;
      $$;
    `);

    // 4. Barcha jadvallarda ENABLE + FORCE ROW LEVEL SECURITY va siyosatlar
    const rlsTables = [
      'hospitals',
      'hospital_specialties',
      'hospital_exceptions',
      'services',
      'doctors',
      'doctor_schedule_templates',
      'doctor_schedule_exceptions',
      'appointments',
      'queues',
      'queue_tickets',
      'queue_events',
      'medical_records',
      'prescriptions',
      'prescription_audit',
      'allergies',
      'notifications',
      'outbox_events',
      'users',
      'otp_codes',
      'verification_tokens',
      'audit_logs',
      'specialties',
    ];

    for (const tbl of rlsTables) {
      await queryRunner.query(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`);
      await queryRunner.query(`ALTER TABLE ${tbl} FORCE ROW LEVEL SECURITY`);
    }

    // --- HOSPITALS ---
    await queryRunner.query(`
      CREATE POLICY p_hospitals_select ON hospitals FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR status = 'ACTIVE'::hospital_status
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND id = app_current_hospital_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_hospitals_insert ON hospitals FOR INSERT WITH CHECK (
        app_current_role() IN ('SUPER_ADMIN', 'PUBLIC', 'PATIENT')
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_hospitals_update ON hospitals FOR UPDATE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND id = app_current_hospital_id())
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND id = app_current_hospital_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_hospitals_delete ON hospitals FOR DELETE USING (app_current_role() = 'SUPER_ADMIN')
    `);

    // --- SPECIALTIES (global katalog) ---
    await queryRunner.query(`CREATE POLICY p_specialties_select ON specialties FOR SELECT USING (true)`);
    await queryRunner.query(`CREATE POLICY p_specialties_write ON specialties FOR ALL USING (app_current_role() = 'SUPER_ADMIN') WITH CHECK (app_current_role() = 'SUPER_ADMIN')`);

    // --- HOSPITAL_SPECIALTIES, HOSPITAL_EXCEPTIONS, SERVICES, DOCTORS, SCHEDULES ---
    for (const tbl of ['hospital_specialties', 'hospital_exceptions', 'services', 'doctors', 'doctor_schedule_templates', 'doctor_schedule_exceptions']) {
      await queryRunner.query(`
        CREATE POLICY p_${tbl}_select ON ${tbl} FOR SELECT USING (
          app_current_role() = 'SUPER_ADMIN'
          OR hospital_id = app_current_hospital_id()
          OR EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status)
        )
      `);
      await queryRunner.query(`
        CREATE POLICY p_${tbl}_write ON ${tbl} FOR ALL USING (
          app_current_role() = 'SUPER_ADMIN'
          OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        ) WITH CHECK (
          app_current_role() = 'SUPER_ADMIN'
          OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        )
      `);
    }

    // --- APPOINTMENTS ---
    await queryRunner.query(`
      CREATE POLICY p_appointments_select ON appointments FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
        OR (app_current_role() = 'PUBLIC' AND status NOT IN ('CANCELLED', 'RESCHEDULED') AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_appointments_insert ON appointments FOR INSERT WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id() AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_appointments_update ON appointments FOR UPDATE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_appointments_delete ON appointments FOR DELETE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
      )
    `);

    // --- QUEUES ---
    await queryRunner.query(`
      CREATE POLICY p_queues_select ON queues FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_queues_write ON queues FOR ALL USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
      )
    `);

    // --- QUEUE_TICKETS ---
    await queryRunner.query(`
      CREATE POLICY p_queue_tickets_select ON queue_tickets FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_queue_tickets_insert ON queue_tickets FOR INSERT WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id() AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_queue_tickets_update ON queue_tickets FOR UPDATE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_queue_tickets_delete ON queue_tickets FOR DELETE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
      )
    `);

    // --- QUEUE_EVENTS ---
    await queryRunner.query(`
      CREATE POLICY p_queue_events_select ON queue_events FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND actor_id = app_current_user_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_queue_events_insert ON queue_events FOR INSERT WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND actor_id = app_current_user_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_queue_events_delete ON queue_events FOR DELETE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
      )
    `);

    // --- MEDICAL_RECORDS, PRESCRIPTIONS, PRESCRIPTION_AUDIT, ALLERGIES ---
    for (const tbl of ['medical_records', 'prescriptions']) {
      await queryRunner.query(`
        CREATE POLICY p_${tbl}_select ON ${tbl} FOR SELECT USING (
          app_current_role() = 'SUPER_ADMIN'
          OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
          OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
        )
      `);
      await queryRunner.query(`
        CREATE POLICY p_${tbl}_write ON ${tbl} FOR ALL USING (
          app_current_role() = 'SUPER_ADMIN'
          OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        ) WITH CHECK (
          app_current_role() = 'SUPER_ADMIN'
          OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        )
      `);
    }

    await queryRunner.query(`
      CREATE POLICY p_prescription_audit_select ON prescription_audit FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_prescription_audit_insert ON prescription_audit FOR INSERT WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
      )
    `);

    await queryRunner.query(`
      CREATE POLICY p_allergies_select ON allergies FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'HOSPITAL_WORKER') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_allergies_write ON allergies FOR ALL USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'HOSPITAL_WORKER') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'HOSPITAL_WORKER') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
      )
    `);

    // --- NOTIFICATIONS ---
    await queryRunner.query(`
      CREATE POLICY p_notifications_select ON notifications FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR user_id = app_current_user_id()
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_notifications_insert ON notifications FOR INSERT WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_notifications_update ON notifications FOR UPDATE USING (
        app_current_role() = 'SUPER_ADMIN' OR user_id = app_current_user_id()
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN' OR user_id = app_current_user_id()
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_notifications_delete ON notifications FOR DELETE USING (app_current_role() = 'SUPER_ADMIN')
    `);

    // --- OUTBOX_EVENTS ---
    await queryRunner.query(`
      CREATE POLICY p_outbox_events_all ON outbox_events FOR ALL USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER', 'PATIENT') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER', 'PATIENT') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
      )
    `);

    // --- USERS (password_hash SELECT cheklangan, qat'iy RLS) ---
    await queryRunner.query(`
      CREATE POLICY p_users_select ON users FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR id = app_current_user_id()
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND (hospital_id = app_current_hospital_id() OR role = 'PATIENT'::user_role))
        OR (app_current_role() IN ('PUBLIC', 'PATIENT') AND role = 'DOCTOR'::user_role AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_users_insert ON users FOR INSERT WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND hospital_id = app_current_hospital_id() AND role IN ('DOCTOR'::user_role, 'REGISTRAR'::user_role))
        OR (app_current_role() = 'PUBLIC' AND role = 'PATIENT'::user_role)
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_users_update ON users FOR UPDATE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR id = app_current_user_id()
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND hospital_id = app_current_hospital_id() AND role IN ('DOCTOR'::user_role, 'REGISTRAR'::user_role))
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR id = app_current_user_id()
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND hospital_id = app_current_hospital_id() AND role IN ('DOCTOR'::user_role, 'REGISTRAR'::user_role))
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_users_delete ON users FOR DELETE USING (app_current_role() = 'SUPER_ADMIN')
    `);

    // --- OTP_CODES & VERIFICATION_TOKENS (faqat SECURITY DEFINER funksiyalar orqali!) ---
    await queryRunner.query(`
      CREATE POLICY p_otp_codes_super_only ON otp_codes FOR ALL USING (app_current_role() = 'SUPER_ADMIN') WITH CHECK (app_current_role() = 'SUPER_ADMIN')
    `);
    await queryRunner.query(`
      CREATE POLICY p_vt_super_only ON verification_tokens FOR ALL USING (app_current_role() = 'SUPER_ADMIN') WITH CHECK (app_current_role() = 'SUPER_ADMIN')
    `);

    // --- AUDIT_LOGS (faqat qo'shish va ko'rish, app rolida UPDATE/DELETE yo'q) ---
    await queryRunner.query(`
      CREATE POLICY p_audit_logs_select ON audit_logs FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND hospital_id = app_current_hospital_id())
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_audit_logs_insert ON audit_logs FOR INSERT WITH CHECK (
        app_current_role() <> 'NONE'
      )
    `);

    // 5. smartflow_app rol huquqlari (rol yaratilmaydi — Band 0, yo'q bo'lsa aniq xato)
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartflow_app') THEN
          RAISE EXCEPTION 'smartflow_app roli PostgreSQL da topilmadi. Avval uni CREATE ROLE smartflow_app WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD ... bilan yarating.';
        END IF;

        EXECUTE 'GRANT USAGE ON SCHEMA public TO smartflow_app';
        EXECUTE 'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO smartflow_app';

        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM smartflow_app';

        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON
          hospitals, hospital_specialties, hospital_exceptions,
          specialties, doctors, services,
          doctor_schedule_templates, doctor_schedule_exceptions,
          appointments, queues, queue_tickets, queue_events,
          medical_records, prescriptions, prescription_audit, allergies,
          notifications, outbox_events, otp_codes, verification_tokens
          TO smartflow_app';

        -- users jadvalida password_hash ustuni app roliga SELECT uchun yopiq
        EXECUTE 'GRANT INSERT, UPDATE, DELETE ON users TO smartflow_app';
        EXECUTE 'GRANT SELECT (id, phone, full_name, role, status, hospital_id, telegram_id, consent_accepted_at, must_change_password, created_at, updated_at) ON users TO smartflow_app';

        -- audit_logs: faqat SELECT va INSERT (UPDATE/DELETE taqiqlanadi!)
        EXECUTE 'GRANT SELECT, INSERT ON audit_logs TO smartflow_app';

        -- SECURITY DEFINER va yordamchi funksiyalar
        EXECUTE 'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO smartflow_app';

        -- Kelajakda yaratiladigan jadvallar va sequence'lar uchun default huquqlar
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO smartflow_app';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO smartflow_app';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO smartflow_app';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rlsTables = [
      'hospitals', 'hospital_specialties', 'hospital_exceptions', 'services', 'doctors',
      'doctor_schedule_templates', 'doctor_schedule_exceptions', 'appointments',
      'queues', 'queue_tickets', 'queue_events', 'medical_records', 'prescriptions',
      'prescription_audit', 'allergies', 'notifications', 'outbox_events', 'users',
      'otp_codes', 'verification_tokens', 'audit_logs', 'specialties',
    ];

    for (const tbl of rlsTables) {
      await queryRunner.query(`ALTER TABLE ${tbl} DISABLE ROW LEVEL SECURITY`);
      await queryRunner.query(`ALTER TABLE ${tbl} NO FORCE ROW LEVEL SECURITY`);
    }

    await queryRunner.query(`DROP POLICY IF EXISTS p_hospitals_select ON hospitals`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_hospitals_insert ON hospitals`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_hospitals_update ON hospitals`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_hospitals_delete ON hospitals`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_specialties_select ON specialties`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_specialties_write ON specialties`);

    for (const tbl of ['hospital_specialties', 'hospital_exceptions', 'services', 'doctors', 'doctor_schedule_templates', 'doctor_schedule_exceptions']) {
      await queryRunner.query(`DROP POLICY IF EXISTS p_${tbl}_select ON ${tbl}`);
      await queryRunner.query(`DROP POLICY IF EXISTS p_${tbl}_write ON ${tbl}`);
    }

    await queryRunner.query(`DROP POLICY IF EXISTS p_appointments_select ON appointments`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_appointments_insert ON appointments`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_appointments_update ON appointments`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_appointments_delete ON appointments`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_queues_select ON queues`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_queues_write ON queues`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_queue_tickets_select ON queue_tickets`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_queue_tickets_insert ON queue_tickets`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_queue_tickets_update ON queue_tickets`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_queue_tickets_delete ON queue_tickets`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_queue_events_select ON queue_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_queue_events_insert ON queue_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_queue_events_delete ON queue_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_medical_records_select ON medical_records`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_medical_records_write ON medical_records`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_prescriptions_select ON prescriptions`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_prescriptions_write ON prescriptions`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_prescription_audit_select ON prescription_audit`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_prescription_audit_insert ON prescription_audit`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_allergies_select ON allergies`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_allergies_write ON allergies`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_notifications_select ON notifications`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_notifications_insert ON notifications`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_notifications_update ON notifications`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_notifications_delete ON notifications`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_all ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_users_select ON users`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_users_insert ON users`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_users_update ON users`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_users_delete ON users`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_otp_codes_super_only ON otp_codes`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_vt_super_only ON verification_tokens`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_audit_logs_select ON audit_logs`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_audit_logs_insert ON audit_logs`);

    await queryRunner.query(`DROP FUNCTION IF EXISTS get_active_hospital_ids_for_worker()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS ensure_doctor_queue(uuid, date)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_queue_public_stats(uuid)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_mark_status(uuid, text, timestamptz)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_mark_verified_by_tg(text, text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_attach_telegram(text, text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_get_by_hash(text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_create(text, text, text, timestamptz, timestamptz)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_count_recent(text, text, timestamptz)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_otp_verify_and_consume(text, text, int)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_otp_create(text, text, timestamptz)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_otp_count_recent(text, timestamptz)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_update_user_verification(uuid, text, timestamptz)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_create_patient(text, text, text, timestamptz)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_by_telegram(text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_by_phone(text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_for_jwt(uuid)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_for_login(text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS app_current_hospital_id()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS app_current_role()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS app_current_user_id()`);

    await queryRunner.query(`ALTER TABLE hospitals ALTER COLUMN verification_method DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE hospitals ALTER COLUMN verification_method TYPE TEXT USING verification_method::TEXT`);
    await queryRunner.query(`DROP TYPE verification_method`);
    await queryRunner.query(`CREATE TYPE verification_method AS ENUM ('ONLINE','ON_SITE')`);
    await queryRunner.query(`
      UPDATE hospitals
      SET verification_method = CASE
        WHEN verification_method = 'JOYIDA' THEN 'ON_SITE'
        ELSE 'ONLINE'
      END
    `);
    await queryRunner.query(`ALTER TABLE hospitals ALTER COLUMN verification_method TYPE verification_method USING verification_method::verification_method`);
    await queryRunner.query(`ALTER TABLE hospitals ALTER COLUMN verification_method SET DEFAULT 'ONLINE'::verification_method`);
  }
}

