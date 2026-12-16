import { MigrationInterface, QueryRunner } from 'typeorm';

export class PatientPasswordAndTelegramPhoneMatch1700000000009 implements MigrationInterface {
  name = 'PatientPasswordAndTelegramPhoneMatch1700000000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Tokensiz /start + kontakt ulashilganda telefon raqami bo'yicha faol (hali egallanmagan) PENDING sessiyani topish
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_vt_find_pending_by_phone(p_phone text)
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
        WHERE vt.phone = p_phone
          AND vt.telegram_user_id IS NULL
          AND vt.status = 'PENDING'::verification_status
          AND vt.expires_at > now()
        ORDER BY vt.created_at DESC
        LIMIT 1;
      $$;
    `);

    // 2. auth_find_user_for_jwt ni kengaytirish (first_name, last_name, login, telegram maydonlari bilan)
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

    // 3. auth_upsert_verified_patient: yangi bemor (parolsiz) yoki parolni tiklash (p_force_password_setup = true)
    // bo'lganda must_change_password = true o'rnatadi
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS auth_upsert_verified_patient(text, text, text, text, text, text, timestamptz)`,
    );
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_upsert_verified_patient(
        p_phone text,
        p_first_name text,
        p_last_name text,
        p_full_name text,
        p_telegram_user_id text,
        p_telegram_chat_id text,
        p_consent_at timestamptz,
        p_force_password_setup boolean DEFAULT false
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
            consent_accepted_at, consent_at, phone_verified_at,
            must_change_password
          )
          VALUES (
            p_phone, p_first_name, p_last_name, p_full_name,
            'PATIENT'::user_role, 'ACTIVE'::user_status,
            p_telegram_user_id, p_telegram_user_id, p_telegram_chat_id,
            p_consent_at, p_consent_at, now(),
            true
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
                WHEN NULLIF(p_first_name, '') IS NOT NULL AND NULLIF(p_last_name, '') IS NOT NULL AND users.role = 'PATIENT'::user_role
                  THEN TRIM(p_first_name) || ' ' || TRIM(p_last_name)
                WHEN NULLIF(p_full_name, '') IS NOT NULL AND users.role = 'PATIENT'::user_role AND users.first_name IS NULL
                  THEN p_full_name
                ELSE users.full_name
              END,
              telegram_id = COALESCE(p_telegram_user_id, users.telegram_id),
              telegram_user_id = COALESCE(p_telegram_user_id, users.telegram_user_id),
              telegram_chat_id = COALESCE(p_telegram_chat_id, users.telegram_chat_id),
              consent_accepted_at = COALESCE(users.consent_accepted_at, p_consent_at),
              consent_at = COALESCE(users.consent_at, p_consent_at),
              phone_verified_at = COALESCE(users.phone_verified_at, now()),
              must_change_password = CASE
                WHEN p_force_password_setup OR users.password_hash IS NULL THEN true
                ELSE users.must_change_password
              END,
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

    // 4. Bemor ism + familiya (+ ixtiyoriy telefon) orqali kirishi uchun qidiruv funksiyasi
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_find_patients_for_name_login(
        p_first_name text,
        p_last_name text,
        p_phone text DEFAULT NULL
      ) RETURNS TABLE (
        id uuid,
        phone varchar,
        password_hash varchar,
        full_name varchar,
        first_name varchar,
        last_name varchar,
        role user_role,
        status user_status,
        hospital_id uuid,
        telegram_user_id varchar,
        telegram_chat_id varchar,
        must_change_password boolean,
        created_at timestamptz,
        updated_at timestamptz
      )
      LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.phone, u.password_hash, u.full_name, u.first_name, u.last_name,
               u.role, u.status, u.hospital_id, u.telegram_user_id, u.telegram_chat_id,
               u.must_change_password, u.created_at, u.updated_at
        FROM users u
        WHERE u.role = 'PATIENT'::user_role
          AND (p_phone IS NULL OR p_phone = '' OR u.phone = p_phone)
          AND (
            (
              LOWER(TRIM(COALESCE(u.first_name, ''))) = LOWER(TRIM(p_first_name))
              AND LOWER(TRIM(COALESCE(u.last_name, ''))) = LOWER(TRIM(p_last_name))
            )
            OR LOWER(TRIM(u.full_name)) = LOWER(TRIM(p_first_name) || ' ' || TRIM(p_last_name))
          )
        ORDER BY (u.password_hash IS NOT NULL) DESC, u.updated_at DESC
        LIMIT 10;
      $$;
    `);

    // 5. Bemor profilini (ism, familiya) va parolini o'rnatish (must_change_password = false)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auth_setup_patient_profile_password(
        p_user_id uuid,
        p_first_name text,
        p_last_name text,
        p_password_hash text DEFAULT NULL
      ) RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        UPDATE users
        SET first_name = COALESCE(NULLIF(TRIM(p_first_name), ''), first_name),
            last_name = COALESCE(NULLIF(TRIM(p_last_name), ''), last_name),
            full_name = CASE
              WHEN NULLIF(TRIM(p_first_name), '') IS NOT NULL AND NULLIF(TRIM(p_last_name), '') IS NOT NULL
                THEN TRIM(p_first_name) || ' ' || TRIM(p_last_name)
              ELSE full_name
            END,
            password_hash = COALESCE(p_password_hash, password_hash),
            must_change_password = CASE
              WHEN p_password_hash IS NOT NULL THEN false
              ELSE must_change_password
            END,
            updated_at = now()
        WHERE id = p_user_id
          AND role = 'PATIENT'::user_role;
      END;
      $$;
    `);

    // 6. Idempotent smartflow_app huquqlari
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartflow_app') THEN
          RAISE EXCEPTION 'smartflow_app roli PostgreSQL da topilmadi.';
        END IF;

        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_vt_find_pending_by_phone(text) TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_find_user_for_jwt(uuid) TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_upsert_verified_patient(text, text, text, text, text, text, timestamptz, boolean) TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_find_patients_for_name_login(text, text, text) TO smartflow_app';
        EXECUTE 'GRANT EXECUTE ON FUNCTION auth_setup_patient_profile_password(uuid, text, text, text) TO smartflow_app';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_setup_patient_profile_password(uuid, text, text, text)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_patients_for_name_login(text, text, text)`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS auth_upsert_verified_patient(text, text, text, text, text, text, timestamptz, boolean)`,
    );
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
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_find_user_for_jwt(uuid)`);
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
    await queryRunner.query(`DROP FUNCTION IF EXISTS auth_vt_find_pending_by_phone(text)`);
  }
}

