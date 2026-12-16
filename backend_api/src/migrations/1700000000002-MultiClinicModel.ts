import { MigrationInterface, QueryRunner } from 'typeorm';

export class MultiClinicModel1700000000002 implements MigrationInterface {
  name = 'MultiClinicModel1700000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Yangi enumlar: hospital_status, verification_method
    await queryRunner.query(`
      CREATE TYPE hospital_status AS ENUM ('PENDING','ACTIVE','REJECTED','SUSPENDED')
    `);
    await queryRunner.query(`
      CREATE TYPE verification_method AS ENUM ('ONLINE','ON_SITE')
    `);

    // 2. user_role enumini xavfsiz yangilash (ADMIN -> HOSPITAL_ADMIN, + SUPER_ADMIN)
    await queryRunner.query(`ALTER TABLE users ALTER COLUMN role DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE users ALTER COLUMN role TYPE TEXT USING role::TEXT`);
    await queryRunner.query(`ALTER TABLE audit_logs ALTER COLUMN actor_role TYPE TEXT USING actor_role::TEXT`);
    await queryRunner.query(`DROP TYPE user_role`);
    await queryRunner.query(`
      CREATE TYPE user_role AS ENUM ('PATIENT','DOCTOR','REGISTRAR','HOSPITAL_ADMIN','SUPER_ADMIN')
    `);
    await queryRunner.query(`UPDATE users SET role = 'HOSPITAL_ADMIN' WHERE role = 'ADMIN'`);
    await queryRunner.query(`UPDATE audit_logs SET actor_role = 'HOSPITAL_ADMIN' WHERE actor_role = 'ADMIN'`);
    await queryRunner.query(`ALTER TABLE users ALTER COLUMN role TYPE user_role USING role::user_role`);
    await queryRunner.query(`ALTER TABLE users ALTER COLUMN role SET DEFAULT 'PATIENT'::user_role`);
    await queryRunner.query(`ALTER TABLE audit_logs ALTER COLUMN actor_role TYPE user_role USING actor_role::user_role`);

    // 3. users jadvali: must_change_password + rol cheklovlari
    await queryRunner.query(`
      ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_single_super_admin ON users ((1)) WHERE role = 'SUPER_ADMIN'
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_single_hospital_admin ON users (hospital_id) WHERE role = 'HOSPITAL_ADMIN'
    `);
    await queryRunner.query(`
      ALTER TABLE users
      ADD CONSTRAINT chk_staff_hospital_id
      CHECK (role IN ('PATIENT', 'SUPER_ADMIN') OR hospital_id IS NOT NULL)
    `);

    // 4. hospitals jadvalini ko'p klinikali maydonlar bilan kengaytirish
    await queryRunner.query(`
      ALTER TABLE hospitals
        ADD COLUMN stir VARCHAR(20),
        ADD COLUMN status hospital_status NOT NULL DEFAULT 'PENDING',
        ADD COLUMN rejection_reason TEXT,
        ADD COLUMN verification_method verification_method NOT NULL DEFAULT 'ONLINE',
        ADD COLUMN created_by_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN verified_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN verified_at TIMESTAMPTZ,
        ADD COLUMN license_number VARCHAR(100),
        ADD COLUMN license_expires_at DATE,
        ADD COLUMN document_path TEXT,
        ADD COLUMN document_hash VARCHAR(128),
        ADD COLUMN document_original_name VARCHAR(255),
        ADD COLUMN document_mime_type VARCHAR(100),
        ADD COLUMN document_size INT,
        ADD COLUMN description_uz TEXT,
        ADD COLUMN description_ru TEXT,
        ADD COLUMN logo_url TEXT,
        ADD COLUMN latitude DOUBLE PRECISION,
        ADD COLUMN longitude DOUBLE PRECISION,
        ADD COLUMN region VARCHAR(120),
        ADD COLUMN district VARCHAR(120),
        ADD COLUMN timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Tashkent',
        ADD COLUMN working_hours JSONB,
        ADD COLUMN is_24_hours BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN checklist JSONB
    `);

    // Mavjud aktiv shifoxonalarni ACTIVE ga o'tkazish
    await queryRunner.query(`
      UPDATE hospitals
      SET status = CASE WHEN is_active THEN 'ACTIVE'::hospital_status ELSE 'SUSPENDED'::hospital_status END
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_hospitals_stir ON hospitals(stir) WHERE stir IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_hospitals_doc_hash ON hospitals(document_hash) WHERE document_hash IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX idx_hospitals_status_coords ON hospitals(status, latitude, longitude)
    `);

    // 5. hospital_specialties va hospital_exceptions jadvallari
    await queryRunner.query(`
      CREATE TABLE hospital_specialties (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        hospital_id  UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
        specialty_id UUID NOT NULL REFERENCES specialties(id) ON DELETE CASCADE,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_hospital_specialty UNIQUE (hospital_id, specialty_id)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX idx_hospital_specialties_spec ON hospital_specialties(specialty_id, hospital_id)
    `);

    await queryRunner.query(`
      CREATE TABLE hospital_exceptions (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        hospital_id    UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
        exception_date DATE NOT NULL,
        is_closed      BOOLEAN NOT NULL DEFAULT TRUE,
        open_time      TIME,
        close_time     TIME,
        reason         TEXT,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_hospital_exception_date UNIQUE (hospital_id, exception_date)
      )
    `);

    // Mavjud doctors ma'lumotlaridan hospital_specialties ni to'ldirish
    await queryRunner.query(`
      INSERT INTO hospital_specialties (hospital_id, specialty_id)
      SELECT DISTINCT hospital_id, specialty_id FROM doctors
      ON CONFLICT DO NOTHING
    `);

    // 6. Klinika izolyatsiyasi / RLS (S1) uchun qolgan jadvallarga hospital_id qo'shish
    await queryRunner.query(`
      ALTER TABLE doctor_schedule_templates
      ADD COLUMN hospital_id UUID REFERENCES hospitals(id) ON DELETE CASCADE
    `);
    await queryRunner.query(`
      UPDATE doctor_schedule_templates dst
      SET hospital_id = d.hospital_id
      FROM doctors d WHERE dst.doctor_id = d.id
    `);
    await queryRunner.query(`ALTER TABLE doctor_schedule_templates ALTER COLUMN hospital_id SET NOT NULL`);

    await queryRunner.query(`
      ALTER TABLE doctor_schedule_exceptions
      ADD COLUMN hospital_id UUID REFERENCES hospitals(id) ON DELETE CASCADE
    `);
    await queryRunner.query(`
      UPDATE doctor_schedule_exceptions dse
      SET hospital_id = d.hospital_id
      FROM doctors d WHERE dse.doctor_id = d.id
    `);
    await queryRunner.query(`ALTER TABLE doctor_schedule_exceptions ALTER COLUMN hospital_id SET NOT NULL`);

    await queryRunner.query(`
      ALTER TABLE queue_tickets
      ADD COLUMN hospital_id UUID REFERENCES hospitals(id) ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      UPDATE queue_tickets qt
      SET hospital_id = q.hospital_id
      FROM queues q WHERE qt.queue_id = q.id
    `);
    await queryRunner.query(`ALTER TABLE queue_tickets ALTER COLUMN hospital_id SET NOT NULL`);

    await queryRunner.query(`
      ALTER TABLE queue_events
      ADD COLUMN hospital_id UUID REFERENCES hospitals(id) ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      UPDATE queue_events qe
      SET hospital_id = q.hospital_id
      FROM queues q WHERE qe.queue_id = q.id
    `);
    await queryRunner.query(`ALTER TABLE queue_events ALTER COLUMN hospital_id SET NOT NULL`);

    await queryRunner.query(`
      ALTER TABLE prescriptions
      ADD COLUMN hospital_id UUID REFERENCES hospitals(id) ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      UPDATE prescriptions p
      SET hospital_id = mr.hospital_id
      FROM medical_records mr WHERE p.medical_record_id = mr.id
    `);
    await queryRunner.query(`ALTER TABLE prescriptions ALTER COLUMN hospital_id SET NOT NULL`);

    await queryRunner.query(`
      ALTER TABLE prescription_audit
      ADD COLUMN hospital_id UUID REFERENCES hospitals(id) ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      UPDATE prescription_audit pa
      SET hospital_id = p.hospital_id
      FROM prescriptions p WHERE pa.prescription_id = p.id
    `);
    await queryRunner.query(`ALTER TABLE prescription_audit ALTER COLUMN hospital_id SET NOT NULL`);

    await queryRunner.query(`
      ALTER TABLE allergies
      ADD COLUMN hospital_id UUID REFERENCES hospitals(id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE notifications
      ADD COLUMN hospital_id UUID REFERENCES hospitals(id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE outbox_events
      ADD COLUMN hospital_id UUID REFERENCES hospitals(id) ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE outbox_events DROP COLUMN IF EXISTS hospital_id`);
    await queryRunner.query(`ALTER TABLE notifications DROP COLUMN IF EXISTS hospital_id`);
    await queryRunner.query(`ALTER TABLE allergies DROP COLUMN IF EXISTS hospital_id`);
    await queryRunner.query(`ALTER TABLE prescription_audit DROP COLUMN IF EXISTS hospital_id`);
    await queryRunner.query(`ALTER TABLE prescriptions DROP COLUMN IF EXISTS hospital_id`);
    await queryRunner.query(`ALTER TABLE queue_events DROP COLUMN IF EXISTS hospital_id`);
    await queryRunner.query(`ALTER TABLE queue_tickets DROP COLUMN IF EXISTS hospital_id`);
    await queryRunner.query(`ALTER TABLE doctor_schedule_exceptions DROP COLUMN IF EXISTS hospital_id`);
    await queryRunner.query(`ALTER TABLE doctor_schedule_templates DROP COLUMN IF EXISTS hospital_id`);

    await queryRunner.query(`DROP TABLE IF EXISTS hospital_exceptions CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS hospital_specialties CASCADE`);

    await queryRunner.query(`DROP INDEX IF EXISTS idx_hospitals_status_coords`);
    await queryRunner.query(`DROP INDEX IF EXISTS uq_hospitals_doc_hash`);
    await queryRunner.query(`DROP INDEX IF EXISTS uq_hospitals_stir`);
    await queryRunner.query(`
      ALTER TABLE hospitals
        DROP COLUMN IF EXISTS checklist,
        DROP COLUMN IF EXISTS is_24_hours,
        DROP COLUMN IF EXISTS working_hours,
        DROP COLUMN IF EXISTS timezone,
        DROP COLUMN IF EXISTS district,
        DROP COLUMN IF EXISTS region,
        DROP COLUMN IF EXISTS longitude,
        DROP COLUMN IF EXISTS latitude,
        DROP COLUMN IF EXISTS logo_url,
        DROP COLUMN IF EXISTS description_ru,
        DROP COLUMN IF EXISTS description_uz,
        DROP COLUMN IF EXISTS document_size,
        DROP COLUMN IF EXISTS document_mime_type,
        DROP COLUMN IF EXISTS document_original_name,
        DROP COLUMN IF EXISTS document_hash,
        DROP COLUMN IF EXISTS document_path,
        DROP COLUMN IF EXISTS license_expires_at,
        DROP COLUMN IF EXISTS license_number,
        DROP COLUMN IF EXISTS verified_at,
        DROP COLUMN IF EXISTS verified_by_id,
        DROP COLUMN IF EXISTS created_by_super_admin,
        DROP COLUMN IF EXISTS verification_method,
        DROP COLUMN IF EXISTS rejection_reason,
        DROP COLUMN IF EXISTS status,
        DROP COLUMN IF EXISTS stir
    `);

    await queryRunner.query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS chk_staff_hospital_id`);
    await queryRunner.query(`DROP INDEX IF EXISTS uq_single_hospital_admin`);
    await queryRunner.query(`DROP INDEX IF EXISTS uq_single_super_admin`);
    await queryRunner.query(`ALTER TABLE users DROP COLUMN IF EXISTS must_change_password`);

    await queryRunner.query(`ALTER TABLE users ALTER COLUMN role DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE users ALTER COLUMN role TYPE TEXT USING role::TEXT`);
    await queryRunner.query(`ALTER TABLE audit_logs ALTER COLUMN actor_role TYPE TEXT USING actor_role::TEXT`);
    await queryRunner.query(`DROP TYPE user_role`);
    await queryRunner.query(`CREATE TYPE user_role AS ENUM ('PATIENT','DOCTOR','REGISTRAR','ADMIN')`);
    await queryRunner.query(`UPDATE users SET role = 'ADMIN' WHERE role IN ('HOSPITAL_ADMIN','SUPER_ADMIN')`);
    await queryRunner.query(`UPDATE audit_logs SET actor_role = 'ADMIN' WHERE actor_role IN ('HOSPITAL_ADMIN','SUPER_ADMIN')`);
    await queryRunner.query(`ALTER TABLE users ALTER COLUMN role TYPE user_role USING role::user_role`);
    await queryRunner.query(`ALTER TABLE users ALTER COLUMN role SET DEFAULT 'PATIENT'::user_role`);
    await queryRunner.query(`ALTER TABLE audit_logs ALTER COLUMN actor_role TYPE user_role USING actor_role::user_role`);

    await queryRunner.query(`DROP TYPE IF EXISTS verification_method`);
    await queryRunner.query(`DROP TYPE IF EXISTS hospital_status`);
  }
}

