import { MigrationInterface, QueryRunner } from 'typeorm';

export class UserProfileAvatar1700000000011 implements MigrationInterface {
  name = 'UserProfileAvatar1700000000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. users.avatar_url ustuni (xodimlar, shifokorlar, direktor va bemor profil rasmi)
    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(255)
    `);

    // 2. auth_find_user_for_jwt ni avatar_url bilan yangilash
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_for_jwt(uuid)`);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_user_for_jwt(p_user_id uuid)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        login varchar,
        full_name varchar,
        first_name varchar,
        last_name varchar,
        avatar_url varchar,
        role user_role,
        status user_status,
        hospital_id uuid,
        telegram_id varchar,
        telegram_user_id varchar,
        telegram_chat_id varchar,
        consent_accepted_at timestamptz,
        consent_at timestamptz,
        phone_verified_at timestamptz,
        must_change_password boolean,
        created_at timestamptz,
        updated_at timestamptz
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.phone, u.login, u.full_name, u.first_name, u.last_name,
               u.avatar_url, u.role, u.status, u.hospital_id,
               u.telegram_id, u.telegram_user_id, u.telegram_chat_id,
               u.consent_accepted_at, u.consent_at, u.phone_verified_at,
               u.must_change_password, u.created_at, u.updated_at
        FROM users u
        WHERE u.id = p_user_id
        LIMIT 1;
      $$;
    `);

    // 3. Joriy foydalanuvchining o'z profil rasmini yangilash (RLS ostida xavfsiz)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_update_user_avatar(
        p_user_id uuid,
        p_avatar_url text
      ) RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        UPDATE users
        SET avatar_url = NULLIF(TRIM(p_avatar_url), ''),
            updated_at = now()
        WHERE id = p_user_id;
      END;
      $$;
    `);

    // 4. Idempotent smartflow_app huquqlari (password_hash hamon SELECT ga yopiq!)
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartflow_app') THEN
          RAISE EXCEPTION 'smartflow_app roli PostgreSQL da topilmadi.';
        END IF;

        EXECUTE 'GRANT SELECT (avatar_url) ON users TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_find_user_for_jwt(uuid) TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_update_user_avatar(uuid, text) TO smartflow_app';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_update_user_avatar(uuid, text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_for_jwt(uuid)`);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_user_for_jwt(p_user_id uuid)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        login varchar,
        full_name varchar,
        first_name varchar,
        last_name varchar,
        role user_role,
        status user_status,
        hospital_id uuid,
        telegram_id varchar,
        telegram_user_id varchar,
        telegram_chat_id varchar,
        consent_accepted_at timestamptz,
        consent_at timestamptz,
        phone_verified_at timestamptz,
        must_change_password boolean,
        created_at timestamptz,
        updated_at timestamptz
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.phone, u.login, u.full_name, u.first_name, u.last_name,
               u.role, u.status, u.hospital_id,
               u.telegram_id, u.telegram_user_id, u.telegram_chat_id,
               u.consent_accepted_at, u.consent_at, u.phone_verified_at,
               u.must_change_password, u.created_at, u.updated_at
        FROM users u
        WHERE u.id = p_user_id
        LIMIT 1;
      $$;
    `);
    await queryRunner.query(`ALTER TABLE users DROP COLUMN IF EXISTS avatar_url`);
  }
}

