import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Queue } from './queue.entity';
import { Appointment } from '../appointments/appointment.entity';
import { User } from '../users/user.entity';
import { TicketStatus } from '../../common/enums';

@Entity('queue_tickets')
export class QueueTicket {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  queueId: string;

  @Column({ type: 'uuid' })
  hospitalId: string;

  @ManyToOne(() => Queue, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'queue_id' })
  queue: Queue;

  @Column({ type: 'uuid', nullable: true })
  appointmentId?: string;

  @ManyToOne(() => Appointment, { nullable: true })
  @JoinColumn({ name: 'appointment_id' })
  appointment?: Appointment;

  @Column({ type: 'uuid' })
  patientId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'patient_id' })
  patient: User;

  @Column({ type: 'smallint' })
  position: number;

  @Column({ type: 'enum', enum: TicketStatus, default: TicketStatus.WAITING })
  status: TicketStatus;

  @Column({ type: 'timestamptz', nullable: true })
  calledAt?: Date;

  @Column({ type: 'timestamptz', nullable: true })
  checkedInAt?: Date;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt?: Date;

  @Column({ type: 'smallint', default: 0 })
  skipCount: number;

  @Column({ type: 'uuid', nullable: true, unique: true })
  idempotencyKey?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
