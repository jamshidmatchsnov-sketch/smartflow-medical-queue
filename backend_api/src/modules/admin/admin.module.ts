import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Hospital } from './hospital.entity';
import { HospitalSpecialty } from './hospital-specialty.entity';
import { HospitalException } from './hospital-exception.entity';
import { Service } from './service.entity';
import { AuditLog } from './audit-log.entity';
import { User } from '../users/user.entity';
import { Doctor } from '../doctors/doctor.entity';
import { Specialty } from '../doctors/specialty.entity';
import { Appointment } from '../appointments/appointment.entity';
import { DoctorScheduleTemplate } from '../doctors/doctor-schedule-template.entity';
import { StaffRecognition } from './staff-recognition.entity';
import { Queue } from '../queues/queue.entity';
import { QueueTicket } from '../queues/queue-ticket.entity';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { SuperAdminService } from './super-admin.service';
import { SuperAdminController } from './super-admin.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Hospital,
      HospitalSpecialty,
      HospitalException,
      Service,
      AuditLog,
      User,
      Doctor,
      Specialty,
      Appointment,
      DoctorScheduleTemplate,
      StaffRecognition,
      Queue,
      QueueTicket,
    ]),
  ],
  controllers: [AdminController, SuperAdminController],
  providers: [AdminService, SuperAdminService],
  exports: [AdminService, SuperAdminService, TypeOrmModule],
})
export class AdminModule {}
