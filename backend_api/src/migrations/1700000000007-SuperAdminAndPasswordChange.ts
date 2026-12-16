import { MigrationInterface, QueryRunner } from 'typeorm';

export class SuperAdminAndPasswordChange1700000000007 implements MigrationInterface {
  name = 'SuperAdminAndPasswordChange1700000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. audit_logs.details (jsonb) — xavfsiz metadata (parol/token saqlanmaydi)
    await queryRunner.query(`
      ALTER TABLE audit_logs
      ADD COLUMN IF NOT EXISTS details jsonb
    `);

    // 2. Joriy parolni tekshirish uchun SECURITY DEFINER funksiya (password_hash SELECT cheklangan)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_user_password_by_id(p_user_id uuid)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        password_hash varchar,
        status user_status,
        must_change_password boolean
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.phone, u.password_hash, u.status, u.must_change_password
        FROM users u
        WHERE u.id = p_user_id
        LIMIT 1;
      $$;
    `);

    // 3. Parolni yangilash va must_change_password = false qilish
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_update_password(
        p_user_id uuid,
        p_password_hash text
      )
      RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        UPDATE users
        SET password_hash = p_password_hash,
            must_change_password = false,
            updated_at = NOW()
        WHERE id = p_user_id;
      END;
      $$;
    `);

    // 4. Idempotent smartflow_app huquqlari
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartflow_app') THEN
          RAISE EXCEPTION 'smartflow_app roli PostgreSQL da topilmadi.';
        END IF;

        EXECUTE 'GRANT SELECT, INSERT ON audit_logs TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_find_user_password_by_id(uuid) TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_update_password(uuid, text) TO smartflow_app';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_update_password(uuid, text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_password_by_id(uuid)`);
    await queryRunner.query(`ALTER TABLE audit_logs DROP COLUMN IF EXISTS details`);
  }
}

