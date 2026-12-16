import { MigrationInterface, QueryRunner } from 'typeorm';

export class DirectorMonitoringAndReceptionTickets1700000000010 implements MigrationInterface {
  name = 'DirectorMonitoringAndReceptionTickets1700000000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. user_role enumiga DIRECTOR (Shifoxona direktori / Monitoring) qiymatini qo'shish
    await queryRunner.query(`ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'DIRECTOR'`);

    // 2. Qabulxonada (REGISTRAR) to'lovlarni qayd etish uchun appointments ustunlari
    await queryRunner.query(`
      ALTER TABLE appointments
        ADD COLUMN IF NOT EXISTS payment_amount NUMERIC(12, 2),
        ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20),
        ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) NOT NULL DEFAULT 'UNPAID',
        ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ
    `);

    // 3. Yaxshi ishlagan xodimlarni taqdirlash (staff_recognitions) jadvali va FORCE RLS
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS staff_recognitions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
        staff_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        badge_type VARCHAR(40) NOT NULL DEFAULT 'APPRECIATION',
        title VARCHAR(180) NOT NULL,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_staff_recognitions_hospital_created
      ON staff_recognitions (hospital_id, created_at DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_staff_recognitions_staff_user
      ON staff_recognitions (staff_user_id, created_at DESC)
    `);

    await queryRunner.query(`ALTER TABLE staff_recognitions ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE staff_recognitions FORCE ROW LEVEL SECURITY`);

    await queryRunner.query(`DROP POLICY IF EXISTS p_staff_recognitions_select ON staff_recognitions`);
    await queryRunner.query(`
      CREATE POLICY p_staff_recognitions_select ON staff_recognitions FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (
          app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER')
          AND hospital_id = app_current_hospital_id()
        )
      )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS p_staff_recognitions_insert ON staff_recognitions`);
    await queryRunner.query(`
      CREATE POLICY p_staff_recognitions_insert ON staff_recognitions FOR INSERT WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (
          app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR')
          AND hospital_id = app_current_hospital_id()
        )
      )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS p_staff_recognitions_delete ON staff_recognitions`);
    await queryRunner.query(`
      CREATE POLICY p_staff_recognitions_delete ON staff_recognitions FOR DELETE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (
          app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR')
          AND hospital_id = app_current_hospital_id()
        )
      )
    `);

    // 4. Qabulxona (REGISTRAR / HOSPITAL_ADMIN) kelgan bemorni telefon raqami va F.I.Sh bo'yicha
    // topishi yoki yangi PATIENT hisobini yaratishi uchun xavfsiz SECURITY DEFINER funksiya
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION reception_find_or_create_patient(
        p_phone text,
        p_first_name text,
        p_last_name text
      ) RETURNS TABLE (
        id uuid,
        phone varchar,
        full_name varchar,
        first_name varchar,
        last_name varchar,
        role user_role,
        status user_status
      )
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE
        v_existing users%ROWTYPE;
        v_full_name text;
      BEGIN
        IF app_current_role() NOT IN ('REGISTRAR', 'HOSPITAL_ADMIN', 'SUPER_ADMIN') THEN
          RAISE EXCEPTION 'Qabulxona bemorini ro''yxatga olishga ruxsat yo''q';
        END IF;

        v_full_name := TRIM(COALESCE(p_first_name, '') || ' ' || COALESCE(p_last_name, ''));
        IF v_full_name = '' THEN
          v_full_name := 'Bemor ' || RIGHT(p_phone, 4);
        END IF;

        SELECT * INTO v_existing FROM users u WHERE u.phone = p_phone LIMIT 1;

        IF v_existing.id IS NOT NULL THEN
          IF v_existing.role <> 'PATIENT'::user_role THEN
            RAISE EXCEPTION 'Ushbu telefon raqami klinika xodimi sifatida band qilingan';
          END IF;

          RETURN QUERY
          UPDATE users
          SET first_name = COALESCE(NULLIF(TRIM(p_first_name), ''), users.first_name),
              last_name = COALESCE(NULLIF(TRIM(p_last_name), ''), users.last_name),
              full_name = CASE
                WHEN NULLIF(v_full_name, '') IS NOT NULL THEN v_full_name
                ELSE users.full_name
              END,
              updated_at = now()
          WHERE users.id = v_existing.id
          RETURNING users.id, users.phone, users.full_name, users.first_name, users.last_name, users.role, users.status;
        ELSE
          RETURN QUERY
          INSERT INTO users (
            phone, first_name, last_name, full_name, role, status, must_change_password
          )
          VALUES (
            p_phone,
            NULLIF(TRIM(p_first_name), ''),
            NULLIF(TRIM(p_last_name), ''),
            v_full_name,
            'PATIENT'::user_role,
            'ACTIVE'::user_status,
            true
          )
          RETURNING users.id, users.phone, users.full_name, users.first_name, users.last_name, users.role, users.status;
        END IF;
      END;
      $$;
    `);

    // 5. RLS siyosatlarida DIRECTOR o'z klinikasini o'qiy olishi va HOSPITAL_ADMIN DIRECTOR yarata olishi
    await queryRunner.query(`DROP POLICY IF EXISTS p_hospitals_select ON hospitals`);
    await queryRunner.query(`
      CREATE POLICY p_hospitals_select ON hospitals FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR status = 'ACTIVE'::hospital_status
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND id = app_current_hospital_id())
      )
    `);

    for (const tbl of [
      'hospital_specialties',
      'hospital_exceptions',
      'services',
      'doctors',
      'doctor_schedule_templates',
      'doctor_schedule_exceptions',
    ]) {
      await queryRunner.query(`DROP POLICY IF EXISTS p_${tbl}_select ON ${tbl}`);
      await queryRunner.query(`
        CREATE POLICY p_${tbl}_select ON ${tbl} FOR SELECT USING (
          app_current_role() = 'SUPER_ADMIN'
          OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
          OR (app_current_role() IN ('PUBLIC', 'PATIENT') AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
        )
      `);
    }

    await queryRunner.query(`DROP POLICY IF EXISTS p_appointments_select ON appointments`);
    await queryRunner.query(`
      CREATE POLICY p_appointments_select ON appointments FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
        OR (app_current_role() = 'PUBLIC' AND status NOT IN ('CANCELLED', 'RESCHEDULED') AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
      )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS p_queues_select ON queues`);
    await queryRunner.query(`
      CREATE POLICY p_queues_select ON queues FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
      )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS p_queue_tickets_select ON queue_tickets`);
    await queryRunner.query(`
      CREATE POLICY p_queue_tickets_select ON queue_tickets FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND patient_id = app_current_user_id())
      )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS p_queue_events_select ON queue_events`);
    await queryRunner.query(`
      CREATE POLICY p_queue_events_select ON queue_events FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
        OR (app_current_role() = 'PATIENT' AND actor_id = app_current_user_id())
      )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS p_audit_logs_select ON audit_logs`);
    await queryRunner.query(`
      CREATE POLICY p_audit_logs_select ON audit_logs FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR') AND hospital_id = app_current_hospital_id())
        OR actor_id = app_current_user_id()
      )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS p_users_select ON users`);
    await queryRunner.query(`
      CREATE POLICY p_users_select ON users FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR id = app_current_user_id()
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DIRECTOR', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND (hospital_id = app_current_hospital_id() OR role = 'PATIENT'::user_role))
        OR (app_current_role() IN ('PUBLIC', 'PATIENT') AND role = 'DOCTOR'::user_role AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
      )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS p_users_insert ON users`);
    await queryRunner.query(`
      CREATE POLICY p_users_insert ON users FOR INSERT WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND hospital_id = app_current_hospital_id() AND role::text IN ('DOCTOR', 'REGISTRAR', 'DIRECTOR'))
        OR (app_current_role() IN ('PUBLIC', 'REGISTRAR', 'HOSPITAL_ADMIN') AND role::text = 'PATIENT' AND hospital_id IS NULL)
      )
    `);

    await queryRunner.query(`DROP POLICY IF EXISTS p_users_update ON users`);
    await queryRunner.query(`
      CREATE POLICY p_users_update ON users FOR UPDATE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR id = app_current_user_id()
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND hospital_id = app_current_hospital_id() AND role::text IN ('DOCTOR', 'REGISTRAR', 'DIRECTOR'))
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR id = app_current_user_id()
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND hospital_id = app_current_hospital_id() AND role::text IN ('DOCTOR', 'REGISTRAR', 'DIRECTOR'))
      )
    `);

    // 6. Idempotent smartflow_app huquqlari
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartflow_app') THEN
          RAISE EXCEPTION 'smartflow_app roli PostgreSQL da topilmadi.';
        END IF;

        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON staff_recognitions TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION reception_find_or_create_patient(text, text, text) TO smartflow_app';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION IF EXISTS reception_find_or_create_patient(text, text, text)`);
    await queryRunner.query(`DROP TABLE IF EXISTS staff_recognitions`);
    await queryRunner.query(`
      ALTER TABLE appointments
        DROP COLUMN IF EXISTS paid_at,
        DROP COLUMN IF EXISTS payment_status,
        DROP COLUMN IF EXISTS payment_method,
        DROP COLUMN IF EXISTS payment_amount
    `);
  }
}
