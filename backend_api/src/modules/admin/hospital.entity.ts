import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';
import { HospitalStatus, VerificationMethod } from '../../common/enums';

export interface DayWorkingHours {
  open: string;   // "09:00"
  close: string;  // "18:00"
  closed?: boolean;
}

export type WorkingHoursMap = Partial<Record<
  'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY',
  DayWorkingHours
>>;

@Entity('hospitals')
export class Hospital {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  stir?: string;

  @Column({
    type: 'enum',
    enum: HospitalStatus,
    default: HospitalStatus.PENDING,
  })
  status: HospitalStatus;

  @Column({ type: 'text', nullable: true })
  rejectionReason?: string;

  @Column({
    type: 'enum',
    enum: VerificationMethod,
    default: VerificationMethod.HUJJAT,
  })
  verificationMethod: VerificationMethod;

  @Column({ type: 'boolean', default: false })
  createdBySuperAdmin: boolean;

  @Column({ type: 'uuid', nullable: true })
  verifiedById?: string;

  @Column({ type: 'timestamptz', nullable: true })
  verifiedAt?: Date;

  @Column({ type: 'varchar', length: 100, nullable: true })
  licenseNumber?: string;

  @Column({ type: 'date', nullable: true })
  licenseExpiresAt?: string;

  @Column({ type: 'text', nullable: true })
  documentPath?: string;

  @Column({ type: 'varchar', length: 128, nullable: true })
  documentHash?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  documentOriginalName?: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  documentMimeType?: string;

  @Column({ type: 'int', nullable: true })
  documentSize?: number;

  @Column({ type: 'text', nullable: true })
  address?: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  phone?: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  email?: string;

  @Column({ type: 'text', nullable: true })
  descriptionUz?: string;

  @Column({ type: 'text', nullable: true })
  descriptionRu?: string;

  @Column({ type: 'text', nullable: true })
  logoUrl?: string;

  @Column({ type: 'double precision', nullable: true })
  latitude?: number;

  @Column({ type: 'double precision', nullable: true })
  longitude?: number;

  @Column({ type: 'varchar', length: 120, nullable: true })
  region?: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  district?: string;

  @Column({ type: 'varchar', length: 64, default: 'Asia/Tashkent' })
  timezone: string;

  @Column({ type: 'jsonb', nullable: true })
  workingHours?: WorkingHoursMap;

  @Column({ name: 'is_24_hours', type: 'boolean', default: false })
  is24Hours: boolean;

  @Column({ type: 'jsonb', nullable: true })
  checklist?: Record<string, boolean>;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
