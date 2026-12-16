import { MigrationInterface, QueryRunner } from 'typeorm';

export class IdempotentAppGrantsAndSecurityDefiner1700000000004
  implements MigrationInterface
{
  name = 'IdempotentAppGrantsAndSecurityDefiner1700000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. app_current_role(): smartflow_app uchun faqat sessiya GUC dan o'qiydi (RLS qat'iy ishlaydi).
    // Faqat cheklangan SECURITY DEFINER funksiyalar (egasi: smartflow) ichida current_user = 'smartflow'
    // bo'lgani sababli auth/OTP/worker funksiyalari FORCE RLS ostida xavfsiz ishlaydi va chaqiruvchi
    // sessiyasiga hech qanday imtiyoz oqib chiqmaydi.
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION app_current_role() RETURNS text
      LANGUAGE sql STABLE AS $$
        SELECT CASE
          WHEN current_user = 'smartflow' THEN 'SUPER_ADMIN'
          ELSE COALESCE(NULLIF(current_setting('app.current_role', true), ''), 'NONE')
        END;
      $$;
    `);

    // 2. Idempotent tarzda smartflow_app huquqlarini tekshirish va qayta berish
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

        -- Barcha funksiyalar va kelajakdagi obyektlar uchun default huquqlar
        EXECUTE 'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO smartflow_app';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO smartflow_app';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO smartflow_app';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO smartflow_app';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION app_current_role() RETURNS text
      LANGUAGE sql STABLE AS $$
        SELECT COALESCE(NULLIF(current_setting('app.current_role', true), ''), 'NONE');
      $$;
    `);
  }
}
