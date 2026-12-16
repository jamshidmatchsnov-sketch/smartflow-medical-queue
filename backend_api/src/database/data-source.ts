import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from './snake-naming.strategy';
import { InitSchema1700000000000 } from '../migrations/1700000000000-InitSchema';
import { AddVerificationTokens1700000000001 } from '../migrations/1700000000001-AddVerificationTokens';
import { MultiClinicModel1700000000002 } from '../migrations/1700000000002-MultiClinicModel';
import { SecurityRlsAndVerification1700000000003 } from '../migrations/1700000000003-SecurityRlsAndVerification';
import { IdempotentAppGrantsAndSecurityDefiner1700000000004 } from '../migrations/1700000000004-IdempotentAppGrantsAndSecurityDefiner';
import { RlsPolicyRefinements1700000000005 } from '../migrations/1700000000005-RlsPolicyRefinements';
import { TelegramRegistrationAuth1700000000006 } from '../migrations/1700000000006-TelegramRegistrationAuth';
import { SuperAdminAndPasswordChange1700000000007 } from '../migrations/1700000000007-SuperAdminAndPasswordChange';
import { AddUserLoginAndClinicDelete1700000000008 } from '../migrations/1700000000008-AddUserLoginAndClinicDelete';
import { PatientPasswordAndTelegramPhoneMatch1700000000009 } from '../migrations/1700000000009-PatientPasswordAndTelegramPhoneMatch';
import { DirectorMonitoringAndReceptionTickets1700000000010 } from '../migrations/1700000000010-DirectorMonitoringAndReceptionTickets';
import { UserProfileAvatar1700000000011 } from '../migrations/1700000000011-UserProfileAvatar';

dotenv.config({
  path: process.env.NODE_ENV === 'test' ? ['.env.test', '.env'] : ['.env'],
});

// Migratsiyalar jadval egasi (smartflow / DB_MIGRATOR_USER) bilan ishga tushiriladi
export const AppMigratorDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_MIGRATOR_USER || process.env.DB_USER,
  password: process.env.DB_MIGRATOR_PASSWORD || process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  migrations: [
    InitSchema1700000000000,
    AddVerificationTokens1700000000001,
    MultiClinicModel1700000000002,
    SecurityRlsAndVerification1700000000003,
    IdempotentAppGrantsAndSecurityDefiner1700000000004,
    RlsPolicyRefinements1700000000005,
    TelegramRegistrationAuth1700000000006,
    SuperAdminAndPasswordChange1700000000007,
    AddUserLoginAndClinicDelete1700000000008,
    PatientPasswordAndTelegramPhoneMatch1700000000009,
    DirectorMonitoringAndReceptionTickets1700000000010,
    UserProfileAvatar1700000000011,
  ],
  synchronize: false,
  namingStrategy: new SnakeNamingStrategy(),
  logging: ['error', 'warn'],
  ssl:
    process.env.DB_SSL === 'true' || process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' }
      : false,
});

