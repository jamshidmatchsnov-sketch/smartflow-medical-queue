import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, ManyToOne, JoinColumn, Unique,
} from 'typeorm';
import { Hospital } from './hospital.entity';
import { Specialty } from '../doctors/specialty.entity';

@Entity('hospital_specialties')
@Unique('uq_hospital_specialty', ['hospitalId', 'specialtyId'])
export class HospitalSpecialty {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  hospitalId: string;

  @ManyToOne(() => Hospital, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hospital_id' })
  hospital: Hospital;

  @Column({ type: 'uuid' })
  specialtyId: string;

  @ManyToOne(() => Specialty, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'specialty_id' })
  specialty: Specialty;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

