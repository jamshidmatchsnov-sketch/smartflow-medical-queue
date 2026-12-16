import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Doctor } from './doctor.entity';
import { Specialty } from './specialty.entity';
import { DoctorScheduleTemplate } from './doctor-schedule-template.entity';
import { DoctorScheduleException } from './doctor-schedule-exception.entity';
import { User } from '../users/user.entity';
import { DoctorsService } from './doctors.service';
import { DoctorsController } from './doctors.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Doctor,
      Specialty,
      DoctorScheduleTemplate,
      DoctorScheduleException,
      User,
    ]),
  ],
  controllers: [DoctorsController],
  providers: [DoctorsService],
  exports: [DoctorsService, TypeOrmModule],
})
export class DoctorsModule {}
