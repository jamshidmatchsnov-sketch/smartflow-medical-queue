import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Hospital } from '../admin/hospital.entity';
import { User } from '../users/user.entity';
import { Doctor } from '../doctors/doctor.entity';
import { Service } from '../admin/service.entity';
import { AppointmentType, AppointmentStatus } from '../../common/enums';

@Entity('appointments')
export class Appointment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  hospitalId: string;

  @ManyToOne(() => Hospital)
  @JoinColumn({ name: 'hospital_id' })
  hospital: Hospital;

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

  @Column({ type: 'uuid', nullable: true })
  serviceId?: string;

  @ManyToOne(() => Service, { nullable: true })
  @JoinColumn({ name: 'service_id' })
  service?: Service;

  @Column({ type: 'enum', enum: AppointmentType, default: AppointmentType.SCHEDULED })
  type: AppointmentType;

  @Column({ type: 'enum', enum: AppointmentStatus, default: AppointmentStatus.BOOKED })
  status: AppointmentStatus;

  @Column({ type: 'timestamptz', nullable: true })
  scheduledStart?: Date;

  @Column({ type: 'timestamptz', nullable: true })
  scheduledEnd?: Date;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @Column({ type: 'text', nullable: true })
  cancelReason?: string;

  @Column({ type: 'uuid', nullable: true, unique: true })
  idempotencyKey?: string;

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  paymentAmount?: number;

  @Column({ type: 'varchar', length: 20, nullable: true })
  paymentMethod?: string;

  @Column({ type: 'varchar', length: 20, default: 'UNPAID' })
  paymentStatus: string;

  @Column({ type: 'timestamptz', nullable: true })
  paidAt?: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
