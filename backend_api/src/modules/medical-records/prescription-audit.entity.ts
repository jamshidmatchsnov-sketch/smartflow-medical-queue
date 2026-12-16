import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Prescription } from './prescription.entity';
import { User } from '../users/user.entity';

@Entity('prescription_audit')
export class PrescriptionAudit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  prescriptionId: string;

  @Column({ type: 'uuid' })
  hospitalId: string;

  @ManyToOne(() => Prescription)
  @JoinColumn({ name: 'prescription_id' })
  prescription: Prescription;

  @Column({ type: 'uuid', nullable: true })
  actorId?: string;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'actor_id' })
  actor?: User;

  @Column({ type: 'varchar', length: 30 })
  action: string;

  @Column({ type: 'int', nullable: true })
  versionBefore?: number;

  @Column({ type: 'jsonb', nullable: true })
  snapshotBefore?: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
