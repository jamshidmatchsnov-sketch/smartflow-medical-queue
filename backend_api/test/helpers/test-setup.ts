import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { runSeed } from '../../src/database/seed';
import { UserRole } from '../../src/common/enums';

export interface TestContext {
  app: INestApplication;
  dataSource: DataSource;
  jwtService: JwtService;
  tokens: {
    patient1: string;
    patient2: string;
    doctor1: string;
    doctor2: string;
    registrar: string;
    admin: string;
    admin2: string;
    registrar2: string;
    doctorClinic2: string;
    superAdmin: string;
  };
  hospital1Id: string;
  hospital2Id: string;
  pendingHospitalId: string;
  doctor1Id: string;
  doctor2Id: string;
  doctorClinic2Id: string;
  pendingDoctorId: string;
  patient1Id: string;
  patient2Id: string;
  registrarId: string;
  adminId: string;
  superAdminId: string;
}

export async function createTestApp(): Promise<TestContext> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(cookieParser('test_cookie_secret_min_32_characters_long'));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.setGlobalPrefix('api/v1');
  await app.init();

  const dataSource = app.get(DataSource);
  const jwtService = app.get(JwtService);

  await runSeed(dataSource);

  const hospital1Id = 'a0000000-0000-4000-8000-000000000001';
  const hospital2Id = 'a0000000-0000-4000-8000-000000000002';
  const pendingHospitalId = 'a0000000-0000-4000-8000-000000000003';

  const patient1Id = 'f0000000-0000-4000-8000-000000000001';
  const patient2Id = 'f0000000-0000-4000-8000-000000000002';
  const doctor1UserId = 'c0000000-0000-4000-8000-000000000011';
  const doctor2UserId = 'c0000000-0000-4000-8000-000000000012';
  const doctorClinic2UserId = 'c0000000-0000-4000-8000-000000000016';

  const doctor1Id = 'd0000000-0000-4000-8000-000000000001';
  const doctor2Id = 'd0000000-0000-4000-8000-000000000002';
  const doctorClinic2Id = 'd0000000-0000-4000-8000-000000000006';
  const pendingDoctorId = 'd0000000-0000-4000-8000-000000000007';

  const registrarId = 'c0000000-0000-4000-8000-000000000002';
  const adminId = 'c0000000-0000-4000-8000-000000000001';
  const admin2Id = 'c0000000-0000-4000-8000-000000000003';
  const registrar2Id = 'c0000000-0000-4000-8000-000000000004';
  const superAdminId = 'c0000000-0000-4000-8000-000000000099';

  const tokens = {
    patient1: jwtService.sign({ sub: patient1Id, role: UserRole.PATIENT }),
    patient2: jwtService.sign({ sub: patient2Id, role: UserRole.PATIENT }),
    doctor1: jwtService.sign({ sub: doctor1UserId, role: UserRole.DOCTOR, hospitalId: hospital1Id }),
    doctor2: jwtService.sign({ sub: doctor2UserId, role: UserRole.DOCTOR, hospitalId: hospital1Id }),
    registrar: jwtService.sign({ sub: registrarId, role: UserRole.REGISTRAR, hospitalId: hospital1Id }),
    admin: jwtService.sign({ sub: adminId, role: UserRole.HOSPITAL_ADMIN, hospitalId: hospital1Id }),
    admin2: jwtService.sign({ sub: admin2Id, role: UserRole.HOSPITAL_ADMIN, hospitalId: hospital2Id }),
    registrar2: jwtService.sign({ sub: registrar2Id, role: UserRole.REGISTRAR, hospitalId: hospital2Id }),
    doctorClinic2: jwtService.sign({ sub: doctorClinic2UserId, role: UserRole.DOCTOR, hospitalId: hospital2Id }),
    superAdmin: jwtService.sign({ sub: superAdminId, role: UserRole.SUPER_ADMIN }),
  };

  return {
    app,
    dataSource,
    jwtService,
    tokens,
    hospital1Id,
    hospital2Id,
    pendingHospitalId,
    doctor1Id,
    doctor2Id,
    doctorClinic2Id,
    pendingDoctorId,
    patient1Id,
    patient2Id,
    registrarId,
    adminId,
    superAdminId,
  };
}

export function getFutureWeekdayDateString(daysAhead = 7): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

export async function queryAsSuperAdmin<T = any>(
  dataSource: DataSource,
  sql: string,
  params: any[] = [],
): Promise<T> {
  return dataSource.transaction(async (em) => {
    await em.query("SELECT set_config('app.current_role', 'SUPER_ADMIN', true)");
    return em.query(sql, params);
  });
}

export async function cleanAppointments(dataSource: DataSource) {
  await dataSource.transaction(async (em) => {
    await em.query("SELECT set_config('app.current_role', 'SUPER_ADMIN', true)");
    await em.query('DELETE FROM prescription_audit;');
    await em.query('DELETE FROM prescriptions;');
    await em.query('DELETE FROM medical_records;');
    await em.query('DELETE FROM appointments;');
    await em.query('DELETE FROM doctor_schedule_exceptions;');
  });
}

export async function cleanQueues(dataSource: DataSource) {
  await dataSource.transaction(async (em) => {
    await em.query("SELECT set_config('app.current_role', 'SUPER_ADMIN', true)");
    await em.query('DELETE FROM queue_events;');
    await em.query('DELETE FROM queue_tickets;');
    await em.query('DELETE FROM queues;');
    await em.query('DELETE FROM prescription_audit;');
    await em.query('DELETE FROM prescriptions;');
    await em.query('DELETE FROM medical_records;');
    await em.query('DELETE FROM appointments;');
    await em.query('DELETE FROM outbox_events;');
    await em.query('DELETE FROM notifications;');
    await em.query('DELETE FROM doctor_schedule_exceptions;');
  });
}
