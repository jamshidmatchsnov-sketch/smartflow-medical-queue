import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MedicalRecord } from './medical-record.entity';
import { Prescription } from './prescription.entity';
import { PrescriptionAudit } from './prescription-audit.entity';
import { Allergy } from './allergy.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      MedicalRecord,
      Prescription,
      PrescriptionAudit,
      Allergy,
    ]),
  ],
  exports: [TypeOrmModule],
})
export class MedicalRecordsModule {}
