import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, ManyToOne, JoinColumn, Unique,
} from 'typeorm';
import { Hospital } from './hospital.entity';

@Entity('hospital_exceptions')
@Unique('uq_hospital_exception_date', ['hospitalId', 'exceptionDate'])
export class HospitalException {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  hospitalId: string;

  @ManyToOne(() => Hospital, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hospital_id' })
  hospital: Hospital;

  @Column({ type: 'date' })
  exceptionDate: string;

  @Column({ type: 'boolean', default: true })
  isClosed: boolean;

  @Column({ type: 'time', nullable: true })
  openTime?: string;

  @Column({ type: 'time', nullable: true })
  closeTime?: string;

  @Column({ type: 'text', nullable: true })
  reason?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

