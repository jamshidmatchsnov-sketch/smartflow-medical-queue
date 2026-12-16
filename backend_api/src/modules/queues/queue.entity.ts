import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Hospital } from '../admin/hospital.entity';
import { Doctor } from '../doctors/doctor.entity';
import { QueueStatus } from '../../common/enums';

@Entity('queues')
export class Queue {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  hospitalId: string;

  @ManyToOne(() => Hospital)
  @JoinColumn({ name: 'hospital_id' })
  hospital: Hospital;

  @Column({ type: 'uuid' })
  doctorId: string;

  @ManyToOne(() => Doctor)
  @JoinColumn({ name: 'doctor_id' })
  doctor: Doctor;

  @Column({ type: 'date' })
  serviceDate: string;

  @Column({ type: 'enum', enum: QueueStatus, default: QueueStatus.ACTIVE })
  status: QueueStatus;

  @Column({ type: 'timestamptz', nullable: true })
  pausedAt?: Date;

  @Column({ type: 'text', nullable: true })
  pausedReason?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
