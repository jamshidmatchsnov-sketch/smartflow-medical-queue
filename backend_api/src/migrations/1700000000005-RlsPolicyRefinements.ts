import { MigrationInterface, QueryRunner } from 'typeorm';

export class RlsPolicyRefinements1700000000005 implements MigrationInterface {
  name = 'RlsPolicyRefinements1700000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Bemorlar check-in qilganda boshqa bemorlar qatorini ko'rmasdan keyingi navbat raqamini olish
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_queue_next_position(p_queue_id uuid)
      RETURNS int
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT COALESCE(MAX(position), 0)::int + 1
        FROM queue_tickets
        WHERE queue_id = p_queue_id AND position > 0;
      $$;
    `);

    // 2. audit_logs SELECT siyosati: INSERT ... RETURNING ishlashi uchun actor_id = joriy foydalanuvchi ruxsati
    await queryRunner.query(`DROP POLICY IF EXISTS p_audit_logs_select ON audit_logs`);
    await queryRunner.query(`
      CREATE POLICY p_audit_logs_select ON audit_logs FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND hospital_id = app_current_hospital_id())
        OR actor_id = app_current_user_id()
      )
    `);

    // 3. Klinika katalog jadvallarida ommaviy o'qish faqat PUBLIC va PATIENT uchun;
    // xodimlar (HOSPITAL_ADMIN, DOCTOR, REGISTRAR, HOSPITAL_WORKER) faqat o'z klinikasini ko'radi!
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
          OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND hospital_id = app_current_hospital_id())
          OR (app_current_role() IN ('PUBLIC', 'PATIENT') AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
        )
      `);
    }

    // 3b. outbox_events: PATIENT faqat ACTIVE klinikaga outbox event yozishi va o'z eventini RETURNING da ko'rishi mumkin
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_all ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_select ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_insert ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_update ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_delete ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_all ON outbox_events`);
    await queryRunner.query(`
      CREATE POLICY p_outbox_events_select ON outbox_events FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
        OR (app_current_role() = 'PATIENT' AND payload->>'userId' = app_current_user_id()::text)
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_outbox_events_insert ON outbox_events FOR INSERT WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
        OR (app_current_role() = 'PATIENT' AND EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status))
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_outbox_events_update ON outbox_events FOR UPDATE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
      )
    `);
    await queryRunner.query(`
      CREATE POLICY p_outbox_events_delete ON outbox_events FOR DELETE USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'HOSPITAL_WORKER') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
      )
    `);

    // 4. Idempotent smartflow_app funksiya huquqi
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartflow_app') THEN
          RAISE EXCEPTION 'smartflow_app roli topilmadi';
        END IF;
        EXECUTE 'GRANT EXECUTE ON FUNCTION get_queue_next_position(uuid) TO smartflow_app';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_select ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_insert ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_update ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_delete ON outbox_events`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_outbox_events_all ON outbox_events`);
    await queryRunner.query(`
      CREATE POLICY p_outbox_events_all ON outbox_events FOR ALL USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER', 'PATIENT') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
      ) WITH CHECK (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR', 'HOSPITAL_WORKER', 'PATIENT') AND (hospital_id IS NULL OR hospital_id = app_current_hospital_id()))
      )
    `);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_queue_next_position(uuid)`);
    await queryRunner.query(`DROP POLICY IF EXISTS p_audit_logs_select ON audit_logs`);
    await queryRunner.query(`
      CREATE POLICY p_audit_logs_select ON audit_logs FOR SELECT USING (
        app_current_role() = 'SUPER_ADMIN'
        OR (app_current_role() = 'HOSPITAL_ADMIN' AND hospital_id = app_current_hospital_id())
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
          OR hospital_id = app_current_hospital_id()
          OR EXISTS (SELECT 1 FROM hospitals h WHERE h.id = hospital_id AND h.status = 'ACTIVE'::hospital_status)
        )
      `);
    }
  }
}

