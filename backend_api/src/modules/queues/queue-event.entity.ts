import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Queue } from './queue.entity';
import { QueueTicket } from './queue-ticket.entity';
import { User } from '../users/user.entity';

@Entity('queue_events')
export class QueueEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  queueId: string;

  @Column({ type: 'uuid' })
  hospitalId: string;

  @ManyToOne(() => Queue)
  @JoinColumn({ name: 'queue_id' })
  queue: Queue;

  @Column({ type: 'uuid', nullable: true })
  ticketId?: string;

  @ManyToOne(() => QueueTicket, { nullable: true })
  @JoinColumn({ name: 'ticket_id' })
  ticket?: QueueTicket;

  @Column({ type: 'uuid', nullable: true })
  actorId?: string;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'actor_id' })
  actor?: User;

  @Column({ type: 'varchar', length: 50 })
  eventType: string;

  @Column({ type: 'smallint', nullable: true })
  oldPosition?: number;

  @Column({ type: 'smallint', nullable: true })
  newPosition?: number;

  @Column({ type: 'varchar', length: 30, nullable: true })
  oldStatus?: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  newStatus?: string;

  @Column({ type: 'jsonb', nullable: true })
  payload?: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
