import { MigrationInterface, QueryRunner } from 'typeorm';

export class TelegramRegistrationAuth1700000000006 implements MigrationInterface {
  name = 'TelegramRegistrationAuth1700000000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. users jadvaliga A-FAZA ustunlari (RLS saqlanadi)
    await queryRunner.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS first_name VARCHAR(100),
        ADD COLUMN IF NOT EXISTS last_name VARCHAR(100),
        ADD COLUMN IF NOT EXISTS telegram_user_id VARCHAR(50),
        ADD COLUMN IF NOT EXISTS telegram_chat_id VARCHAR(50),
        ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ
    `);

    // Mavjud qiymatlarni sinxronlash
    await queryRunner.query(`
      UPDATE users
      SET telegram_user_id = COALESCE(telegram_user_id, telegram_id),
          consent_at = COALESCE(consent_at, consent_accepted_at)
      WHERE telegram_id IS NOT NULL OR consent_accepted_at IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_users_telegram_user_id
      ON users(telegram_user_id) WHERE telegram_user_id IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_users_telegram_chat_id
      ON users(telegram_chat_id) WHERE telegram_chat_id IS NOT NULL
    `);

    // 2. verification_tokens jadvaliga ism, familiya, chat_id, maqsad va kod yuborilgan vaqt
    await queryRunner.query(`
      ALTER TABLE verification_tokens
        ADD COLUMN IF NOT EXISTS first_name VARCHAR(100),
        ADD COLUMN IF NOT EXISTS last_name VARCHAR(100),
        ADD COLUMN IF NOT EXISTS purpose VARCHAR(20) NOT NULL DEFAULT 'REGISTER',
        ADD COLUMN IF NOT EXISTS telegram_chat_id VARCHAR(50),
        ADD COLUMN IF NOT EXISTS code_sent_at TIMESTAMPTZ
    `);

    // 3. Cheklangan SECURITY DEFINER funksiyalar (A-FAZA Telegram + OTP)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_create_session(
        p_token_hash text,
        p_phone text,
        p_first_name text,
        p_last_name text,
        p_purpose text,
        p_ip text,
        p_consent_at timestamptz,
        p_expires_at timestamptz
      ) RETURNS uuid
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE v_id uuid;
      BEGIN
        INSERT INTO verification_tokens (
          token_hash, phone, first_name, last_name, purpose,
          status, ip_address, consent_accepted_at, expires_at
        )
        VALUES (
          p_token_hash, p_phone, p_first_name, p_last_name, COALESCE(p_purpose, 'REGISTER'),
          'PENDING'::verification_status, p_ip, p_consent_at, p_expires_at
        )
        RETURNING id INTO v_id;
        RETURN v_id;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_get_session(p_token_hash text)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        first_name varchar,
        last_name varchar,
        purpose varchar,
        telegram_user_id varchar,
        telegram_chat_id varchar,
        status verification_status,
        consent_accepted_at timestamptz,
        code_sent_at timestamptz,
        expires_at timestamptz,
        used_at timestamptz,
        created_at timestamptz
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT vt.id, vt.phone, vt.first_name, vt.last_name, vt.purpose,
               vt.telegram_user_id, vt.telegram_chat_id, vt.status,
               vt.consent_accepted_at, vt.code_sent_at, vt.expires_at,
               vt.used_at, vt.created_at
        FROM verification_tokens vt
        WHERE vt.token_hash = p_token_hash
        LIMIT 1;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_attach_tg_chat(
        p_token_hash text,
        p_telegram_user_id text,
        p_telegram_chat_id text
      ) RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        UPDATE verification_tokens
        SET telegram_user_id = p_telegram_user_id,
            telegram_chat_id = p_telegram_chat_id
        WHERE token_hash = p_token_hash;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_find_pending_by_tg(p_telegram_user_id text)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        first_name varchar,
        last_name varchar,
        purpose varchar,
        telegram_user_id varchar,
        telegram_chat_id varchar,
        status verification_status,
        expires_at timestamptz
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT vt.id, vt.phone, vt.first_name, vt.last_name, vt.purpose,
               vt.telegram_user_id, vt.telegram_chat_id, vt.status, vt.expires_at
        FROM verification_tokens vt
        WHERE vt.telegram_user_id = p_telegram_user_id
          AND vt.status = 'PENDING'::verification_status
          AND vt.expires_at > now()
        ORDER BY vt.created_at DESC
        LIMIT 1;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_mark_status(p_id uuid, p_status text, p_used_at timestamptz DEFAULT NULL)
      RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        UPDATE verification_tokens
        SET status = p_status::verification_status,
            used_at = COALESCE(p_used_at, used_at)
        WHERE id = p_id;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_mark_code_sent(
        p_id uuid,
        p_phone text,
        p_telegram_user_id text,
        p_telegram_chat_id text
      ) RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        UPDATE verification_tokens
        SET phone = p_phone,
            telegram_user_id = p_telegram_user_id,
            telegram_chat_id = p_telegram_chat_id,
            status = 'VERIFIED'::verification_status,
            code_sent_at = now()
        WHERE id = p_id;
      END;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_otp_last_created(p_phone text)
      RETURNS timestamptz
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT MAX(created_at) FROM otp_codes WHERE phone = p_phone;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_user_profile_by_phone(p_phone text)
      RETURNS TABLE (
        id uuid,
        phone varchar,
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
        SELECT u.id, u.phone, u.full_name, u.first_name, u.last_name,
               u.role, u.status, u.hospital_id,
               u.telegram_id, u.telegram_user_id, u.telegram_chat_id,
               u.consent_accepted_at, u.consent_at, u.phone_verified_at,
               u.must_change_password, u.created_at, u.updated_at
        FROM users u
        WHERE u.phone = p_phone
        LIMIT 1;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_user_by_tg_any(p_telegram_user_id text, p_telegram_chat_id text DEFAULT NULL)
      RETURNS TABLE (
        id uuid,
        phone varchar,
        telegram_user_id varchar,
        telegram_chat_id varchar
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.phone, COALESCE(u.telegram_user_id, u.telegram_id) AS telegram_user_id, u.telegram_chat_id
        FROM users u
        WHERE u.telegram_id = p_telegram_user_id
           OR u.telegram_user_id = p_telegram_user_id
           OR (p_telegram_chat_id IS NOT NULL AND u.telegram_chat_id = p_telegram_chat_id)
        LIMIT 1;
      $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_upsert_verified_patient(
        p_phone text,
        p_first_name text,
        p_last_name text,
        p_full_name text,
        p_telegram_user_id text,
        p_telegram_chat_id text,
        p_consent_at timestamptz
      ) RETURNS TABLE (
        id uuid,
        phone varchar,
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
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE v_existing_id uuid;
      BEGIN
        SELECT u.id INTO v_existing_id FROM users u WHERE u.phone = p_phone LIMIT 1;

        IF v_existing_id IS NULL THEN
          RETURN QUERY
          INSERT INTO users (
            phone, first_name, last_name, full_name, role, status,
            telegram_id, telegram_user_id, telegram_chat_id,
            consent_accepted_at, consent_at, phone_verified_at
          )
          VALUES (
            p_phone, p_first_name, p_last_name, p_full_name,
            'PATIENT'::user_role, 'ACTIVE'::user_status,
            p_telegram_user_id, p_telegram_user_id, p_telegram_chat_id,
            p_consent_at, p_consent_at, now()
          )
          RETURNING users.id, users.phone, users.full_name, users.first_name, users.last_name,
                    users.role, users.status, users.hospital_id,
                    users.telegram_id, users.telegram_user_id, users.telegram_chat_id,
                    users.consent_accepted_at, users.consent_at, users.phone_verified_at,
                    users.must_change_password, users.created_at, users.updated_at;
        ELSE
          RETURN QUERY
          UPDATE users
          SET first_name = COALESCE(NULLIF(p_first_name, ''), users.first_name),
              last_name = COALESCE(NULLIF(p_last_name, ''), users.last_name),
              full_name = CASE
                WHEN NULLIF(p_full_name, '') IS NOT NULL AND users.role = 'PATIENT'::user_role
                  THEN p_full_name
                ELSE users.full_name
              END,
              telegram_id = COALESCE(p_telegram_user_id, users.telegram_id),
              telegram_user_id = COALESCE(p_telegram_user_id, users.telegram_user_id),
              telegram_chat_id = COALESCE(p_telegram_chat_id, users.telegram_chat_id),
              consent_accepted_at = COALESCE(users.consent_accepted_at, p_consent_at),
              consent_at = COALESCE(users.consent_at, p_consent_at),
              phone_verified_at = COALESCE(users.phone_verified_at, now()),
              updated_at = now()
          WHERE users.id = v_existing_id
          RETURNING users.id, users.phone, users.full_name, users.first_name, users.last_name,
                    users.role, users.status, users.hospital_id,
                    users.telegram_id, users.telegram_user_id, users.telegram_chat_id,
                    users.consent_accepted_at, users.consent_at, users.phone_verified_at,
                    users.must_change_password, users.created_at, users.updated_at;
        END IF;
      END;
      $$;
    `);

    // 4. Idempotent smartflow_app huquqlari (yangi users ustunlari + yangi funksiyalar!)
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartflow_app') THEN
          RAISE EXCEPTION 'smartflow_app roli PostgreSQL da topilmadi.';
        END IF;

        EXECUTE 'GRANT SELECT (
          id, phone, full_name, first_name, last_name,
          role, status, hospital_id,
          telegram_id, telegram_user_id, telegram_chat_id,
          consent_accepted_at, consent_at, phone_verified_at,
          must_change_password, created_at, updated_at
        ) ON users TO smartflow_app';

        EXECUTE 'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO smartflow_app';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_upsert_verified_patient(text, text, text, text, text, text, timestamptz)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_by_tg_any(text, text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_profile_by_phone(text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_otp_last_created(text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_mark_code_sent(uuid, text, text, text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_find_pending_by_tg(text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_attach_tg_chat(text, text, text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_get_session(text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_create_session(text, text, text, text, text, text, timestamptz, timestamptz)`);
    await queryRunner.query(`DROP INDEX IF EXISTS uq_users_telegram_chat_id`);
    await queryRunner.query(`DROP INDEX IF EXISTS uq_users_telegram_user_id`);
    await queryRunner.query(`
      ALTER TABLE verification_tokens
        DROP COLUMN IF EXISTS code_sent_at,
        DROP COLUMN IF EXISTS telegram_chat_id,
        DROP COLUMN IF EXISTS purpose,
        DROP COLUMN IF EXISTS last_name,
        DROP COLUMN IF EXISTS first_name
    `);
    await queryRunner.query(`
      ALTER TABLE users
        DROP COLUMN IF EXISTS phone_verified_at,
        DROP COLUMN IF EXISTS consent_at,
        DROP COLUMN IF EXISTS telegram_chat_id,
        DROP COLUMN IF EXISTS telegram_user_id,
        DROP COLUMN IF EXISTS last_name,
        DROP COLUMN IF EXISTS first_name
    `);
  }
}

