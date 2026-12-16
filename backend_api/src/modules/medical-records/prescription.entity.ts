import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { MedicalRecord } from './medical-record.entity';
import { User } from '../users/user.entity';
import { Doctor } from '../doctors/doctor.entity';
import { PrescriptionStatus } from '../../common/enums';

@Entity('prescriptions')
export class Prescription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  medicalRecordId: string;

  @Column({ type: 'uuid' })
  hospitalId: string;

  @ManyToOne(() => MedicalRecord, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'medical_record_id' })
  medicalRecord: MedicalRecord;

  @Column({ type: 'uuid' })
  patientId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'patient_id' })
  patient: User;

  @Column({ type: 'uuid' })
  doctorId: string;

  @ManyToOne(() => Doctor)
  @JoinColumn({ name: 'doctor_id' })
  doctor: Doctor;

  @Column({ type: 'varchar', length: 300 })
  drugName: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  activeSubstance?: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  dosage?: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  form?: string;

  @Column({ type: 'text', nullable: true })
  instructions?: string;

  @Column({ type: 'smallint', nullable: true })
  durationDays?: number;

  @Column({ type: 'enum', enum: PrescriptionStatus, default: PrescriptionStatus.ACTIVE })
  status: PrescriptionStatus;

  @Column({ type: 'int', default: 1 })
  version: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
