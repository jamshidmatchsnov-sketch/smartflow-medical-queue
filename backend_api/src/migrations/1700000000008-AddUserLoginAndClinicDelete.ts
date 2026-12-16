import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserLoginAndClinicDelete1700000000008 implements MigrationInterface {
  name = 'AddUserLoginAndClinicDelete1700000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. users.login ustuni (shifoxona nomi yoki maxsus login bilan kirish uchun)
    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS login varchar(150)
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_users_login_lower
      ON users (LOWER(login))
      WHERE login IS NOT NULL
    `);

    // 2. auth_find_user_for_login: telefon raqami, users.login Yoki klinika adminining shifoxona nomi bo'yicha topadi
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
           OR (u.login IS NOT NULL AND LOWER(TRIM(u.login)) = LOWER(TRIM(p_phone)))
           OR (
             u.role = 'HOSPITAL_ADMIN'::user_role
             AND EXISTS (
               SELECT 1 FROM hospitals h
               WHERE h.id = u.hospital_id
                 AND LOWER(TRIM(h.name)) = LOWER(TRIM(p_phone))
             )
           )
        LIMIT 1;
      $$;
    `);

    // 3. Platforma bo'yicha login bandligini tekshirish (RLS ostida HOSPITAL_ADMIN uchun)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_check_login_exists(p_login text)
      RETURNS boolean
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT EXISTS (
          SELECT 1 FROM users u
          WHERE u.login IS NOT NULL AND LOWER(TRIM(u.login)) = LOWER(TRIM(p_login))
        );
      $$;
    `);

    // 4. SUPER_ADMIN klinikani o'chirganda prescription_audit ham o'chirilishi uchun RLS DELETE siyosati
    await queryRunner.query(`DROP POLICY IF EXISTS p_prescription_audit_delete ON prescription_audit`);
    await queryRunner.query(`
      CREATE POLICY p_prescription_audit_delete ON prescription_audit FOR DELETE USING (
        app_current_role() = 'SUPER_ADMIN'
      )
    `);

    // 5. Idempotent smartflow_app huquqlari (password_hash hamon SELECT ga yopiq!)
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartflow_app') THEN
          RAISE EXCEPTION 'smartflow_app roli PostgreSQL da topilmadi.';
        END IF;

        EXECUTE 'GRANT SELECT (login) ON users TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_find_user_for_login(text) TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_check_login_exists(text) TO smartflow_app';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP POLICY IF EXISTS p_prescription_audit_delete ON prescription_audit`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_check_login_exists(text)`);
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
    await queryRunner.query(`DROP INDEX IF EXISTS uq_users_login_lower`);
    await queryRunner.query(`ALTER TABLE users DROP COLUMN IF EXISTS login`);
  }
}

