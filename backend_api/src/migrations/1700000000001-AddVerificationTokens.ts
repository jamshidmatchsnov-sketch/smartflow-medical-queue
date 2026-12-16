import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVerificationTokens1700000000001 implements MigrationInterface {
  name = 'AddVerificationTokens1700000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE verification_status AS ENUM ('PENDING', 'VERIFIED', 'EXPIRED', 'USED');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS verification_tokens (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        token_hash VARCHAR(64) NOT NULL UNIQUE,
        phone VARCHAR(20),
        telegram_user_id VARCHAR(50),
        status verification_status NOT NULL DEFAULT 'PENDING',
        consent_accepted_at TIMESTAMPTZ,
        ip_address VARCHAR(45),
        expires_at TIMESTAMPTZ NOT NULL,
        used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_verification_tokens_phone ON verification_tokens(phone);
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_verification_tokens_telegram_user_id ON verification_tokens(telegram_user_id);
    `);

    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS telegram_id VARCHAR(50) UNIQUE,
      ADD COLUMN IF NOT EXISTS consent_accepted_at TIMESTAMPTZ;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE users
      DROP COLUMN IF EXISTS consent_accepted_at,
      DROP COLUMN IF EXISTS telegram_id;
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS verification_tokens;
    `);

    await queryRunner.query(`
      DROP TYPE IF EXISTS verification_status;
    `);
  }
}

