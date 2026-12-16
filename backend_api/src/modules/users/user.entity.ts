import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';
import { UserRole, UserStatus } from '../../common/enums';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 20, unique: true })
  phone: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  login?: string;

  @Column({ type: 'varchar', length: 255, nullable: true, select: false })
  passwordHash?: string;

  @Column({ type: 'varchar', length: 200 })
  fullName: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  firstName?: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  lastName?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  avatarUrl?: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.PATIENT })
  role: UserRole;

  @Column({ type: 'enum', enum: UserStatus, default: UserStatus.ACTIVE })
  status: UserStatus;

  @Column({ type: 'uuid', nullable: true })
  hospitalId?: string;

  @Column({ type: 'varchar', length: 50, nullable: true, unique: true })
  telegramId?: string;

  @Column({ type: 'varchar', length: 50, nullable: true, unique: true })
  telegramUserId?: string;

  @Column({ type: 'varchar', length: 50, nullable: true, unique: true })
  telegramChatId?: string;

  @Column({ type: 'timestamptz', nullable: true })
  consentAcceptedAt?: Date;

  @Column({ type: 'timestamptz', nullable: true })
  consentAt?: Date;

  @Column({ type: 'timestamptz', nullable: true })
  phoneVerifiedAt?: Date;

  @Column({ type: 'boolean', default: false })
  mustChangePassword: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
