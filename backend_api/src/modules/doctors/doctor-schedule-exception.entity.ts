import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Doctor } from './doctor.entity';

export enum ScheduleExceptionType {
  DAY_OFF = 'DAY_OFF',
  CUSTOM_HOURS = 'CUSTOM_HOURS',
  BREAK = 'BREAK',
}

@Entity('doctor_schedule_exceptions')
export class DoctorScheduleException {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  doctorId: string;

  @Column({ type: 'uuid' })
  hospitalId: string;

  @ManyToOne(() => Doctor, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'doctor_id' })
  doctor: Doctor;

  @Column({ type: 'date' })
  exceptionDate: string;

  @Column({ type: 'enum', enum: ScheduleExceptionType })
  exceptionType: ScheduleExceptionType;

  @Column({ type: 'time', nullable: true })
  startTime?: string;

  @Column({ type: 'time', nullable: true })
  endTime?: string;

  @Column({ type: 'text', nullable: true })
  reason?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
