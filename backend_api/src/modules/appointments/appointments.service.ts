import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { Appointment } from './appointment.entity';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { CancelAppointmentDto } from './dto/cancel-appointment.dto';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto';
import { User } from '../users/user.entity';
import { AuditLog } from '../admin/audit-log.entity';
import { Doctor } from '../doctors/doctor.entity';
import {
  AppointmentType,
  AppointmentStatus,
  HospitalStatus,
  UserRole,
} from '../../common/enums';
import { DbContextService } from '../../database/db-context.service';

export interface JwtUser {
  id?: string;
  sub?: string;
  role: UserRole;
  hospitalId?: string;
}

@Injectable()
export class AppointmentsService {
  constructor(
    @InjectRepository(Appointment)
    private readonly appointmentRepoFallback: Repository<Appointment>,
    @InjectRepository(User)
    private readonly userRepoFallback: Repository<User>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepoFallback: Repository<AuditLog>,
    @InjectRepository(Doctor)
    private readonly doctorRepoFallback: Repository<Doctor>,
    private readonly dataSource: DataSource,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private get appointmentRepo(): Repository<Appointment> {
    return this.dbContext ? this.dbContext.getRepository(Appointment, this.appointmentRepoFallback) : this.appointmentRepoFallback;
  }

  private get userRepo(): Repository<User> {
    return this.dbContext ? this.dbContext.getRepository(User, this.userRepoFallback) : this.userRepoFallback;
  }

  private get auditLogRepo(): Repository<AuditLog> {
    return this.dbContext ? this.dbContext.getRepository(AuditLog, this.auditLogRepoFallback) : this.auditLogRepoFallback;
  }

  private get doctorRepo(): Repository<Doctor> {
    return this.dbContext ? this.dbContext.getRepository(Doctor, this.doctorRepoFallback) : this.doctorRepoFallback;
  }

  private getUserId(user: JwtUser): string {
    return user.id || user.sub || '';
  }

  /**
   * SERIALIZABLE tranzaksiyani xatolarga bardoshli bajarish.
   * 40001 (serialization_failure) da 1-2 marta retry qiladi.
   * 23505 (unique_violation), 40001 yoki 40P01 (deadlock) da ConflictException (409) beradi.
   */
  private async executeInTransactionWithRetry<T>(
    action: (em: EntityManager) => Promise<T>,
    maxRetries = 2,
  ): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        if (this.dbContext) {
          return await this.dbContext.runInTransaction(action, 'SERIALIZABLE');
        }
        return await this.dataSource.transaction('SERIALIZABLE', action);
      } catch (err: any) {
        attempt++;
        const code = err?.code || err?.driverError?.code;
        const isSerialization = code === '40001';
        const isUniqueViolation = code === '23505';
        const isDeadlock = code === '40P01';

        if (isSerialization && attempt <= maxRetries) {
          await new Promise((res) => setTimeout(res, 30 + Math.random() * 50));
          continue;
        }

        if (isSerialization || isUniqueViolation || isDeadlock) {
          throw new ConflictException(
            'Bu vaqt allaqachon band yoki to\'qnashuv yuz berdi. Boshqa vaqtni tanlang.',
          );
        }

        throw err;
      }
    }
  }

  // ──────────────────────────────────────────────────────────
  // Qabul yaratish
  // ──────────────────────────────────────────────────────────

  async create(dto: CreateAppointmentDto, currentUser: JwtUser): Promise<Appointment> {
    const currentUserId = this.getUserId(currentUser);

    // 1. Idempotency tekshiruvi
    if (dto.idempotencyKey) {
      const existing = await this.appointmentRepo.findOne({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) return existing;
    }

    // 2. Shifokor va klinika faolligini tekshirish
    const doctor = await this.doctorRepo.findOne({
      where: { id: dto.doctorId },
      relations: { hospital: true },
    });
    if (!doctor) {
      throw new NotFoundException('Shifokor topilmadi');
    }
    if (doctor.hospital && doctor.hospital.status !== HospitalStatus.ACTIVE) {
      throw new BadRequestException('Ushbu klinika hozircha qabullar uchun ochiq emas');
    }

    const isClinicStaff = [
      UserRole.REGISTRAR,
      UserRole.HOSPITAL_ADMIN,
      UserRole.DOCTOR,
    ].includes(currentUser.role);
    if (isClinicStaff && currentUser.hospitalId && currentUser.hospitalId !== doctor.hospitalId) {
      throw new ForbiddenException('Boshqa klinika shifokoriga qabul yaratish taqiqlanadi');
    }
    const hospitalId = doctor.hospitalId;

    // 3. SCHEDULED uchun vaqt majburiy
    if (dto.type === AppointmentType.SCHEDULED) {
      if (!dto.scheduledStart || !dto.scheduledEnd) {
        throw new BadRequestException(
          'SCHEDULED qabul uchun scheduledStart va scheduledEnd majburiy',
        );
      }
      const start = new Date(dto.scheduledStart);
      const end = new Date(dto.scheduledEnd);
      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        throw new BadRequestException('Vaqt formati noto\'g\'ri');
      }
      if (end <= start) {
        throw new BadRequestException('scheduledEnd scheduledStart dan katta bo\'lishi kerak');
      }
      if (start < new Date()) {
        throw new BadRequestException('O\'tgan vaqtga qabul yaratib bo\'lmaydi');
      }
    }

    // 4. Bemor kimligini aniqlash va tekshirish
    let patientId = currentUserId;
    let isRegistrarBooking = false;

    if ([UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN].includes(currentUser.role)) {
      if (dto.patientId) {
        const patient = await this.userRepo.findOne({ where: { id: dto.patientId } });
        if (!patient) {
          throw new NotFoundException('Bemor topilmadi');
        }
        if (patient.role !== UserRole.PATIENT) {
          throw new BadRequestException('Tanlangan foydalanuvchi bemor emas');
        }
        patientId = dto.patientId;
        isRegistrarBooking = true;
      } else {
        throw new BadRequestException('Registrator uchun patientId kiritilishi shart');
      }
    } else {
      patientId = currentUserId;
    }

    // 5. SCHEDULED — tranzaksiyada yaratish
    if (dto.type === AppointmentType.SCHEDULED) {
      return this.executeInTransactionWithRetry(async (em) => {
        const overlap = await em
          .createQueryBuilder(Appointment, 'a')
          .where('a.doctorId = :doctorId', { doctorId: dto.doctorId })
          .andWhere('a.status NOT IN (:...cancelledStatuses)', {
            cancelledStatuses: [AppointmentStatus.CANCELLED, AppointmentStatus.RESCHEDULED],
          })
          .andWhere('a.scheduledStart < :end AND a.scheduledEnd > :start', {
            start: dto.scheduledStart,
            end: dto.scheduledEnd,
          })
          .setLock('pessimistic_write')
          .getOne();

        if (overlap) {
          throw new ConflictException(
            'Bu vaqt allaqachon band. Boshqa vaqtni tanlang.',
          );
        }

        const appointment = em.create(Appointment, {
          hospitalId,
          patientId,
          doctorId: dto.doctorId,
          serviceId: dto.serviceId,
          type: dto.type,
          status: AppointmentStatus.BOOKED,
          scheduledStart: new Date(dto.scheduledStart!),
          scheduledEnd: new Date(dto.scheduledEnd!),
          notes: dto.notes,
          idempotencyKey: dto.idempotencyKey,
          createdBy: currentUserId,
        });

        const saved = await em.save(appointment);

        if (isRegistrarBooking) {
          const auditLog = em.create(AuditLog, {
            actorId: currentUserId,
            actorRole: currentUser.role,
            action: 'CREATE_APPOINTMENT_FOR_PATIENT',
            resource: 'appointments',
            resourceId: saved.id,
            hospitalId,
          });
          await em.save(auditLog);
        }

        return saved;
      });
    }

    // 6. WALK_IN_QUEUE
    const appointment = this.appointmentRepo.create({
      hospitalId,
      patientId,
      doctorId: dto.doctorId,
      serviceId: dto.serviceId,
      type: AppointmentType.WALK_IN_QUEUE,
      status: AppointmentStatus.WAITING,
      notes: dto.notes,
      idempotencyKey: dto.idempotencyKey,
      createdBy: currentUserId,
    });

    const saved = await this.appointmentRepo.save(appointment);

    if (isRegistrarBooking) {
      const auditLog = this.auditLogRepo.create({
        actorId: currentUserId,
        actorRole: currentUser.role,
        action: 'CREATE_APPOINTMENT_FOR_PATIENT',
        resource: 'appointments',
        resourceId: saved.id,
        hospitalId,
      });
      await this.auditLogRepo.save(auditLog);
    }

    return saved;
  }

  // ──────────────────────────────────────────────────────────
  // Ko'chirish (Reschedule)
  // ──────────────────────────────────────────────────────────

  async reschedule(
    id: string,
    dto: RescheduleAppointmentDto,
    currentUser: JwtUser,
  ): Promise<Appointment> {
    const currentUserId = this.getUserId(currentUser);
    const appointment = await this.findOne(id, currentUser);

    const canReschedule =
      appointment.patientId === currentUserId ||
      [UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN, UserRole.REGISTRAR].includes(currentUser.role);

    if (!canReschedule) {
      throw new ForbiddenException('Siz bu qabulni ko\'chira olmaysiz');
    }

    const nonReschedulableStatuses = [
      AppointmentStatus.CANCELLED,
      AppointmentStatus.COMPLETED,
      AppointmentStatus.IN_PROGRESS,
      AppointmentStatus.RESCHEDULED,
    ];
    if (nonReschedulableStatuses.includes(appointment.status)) {
      throw new BadRequestException(
        `${appointment.status} holatidagi qabulni ko'chirib bo'lmaydi`,
      );
    }

    const start = new Date(dto.scheduledStart);
    const end = new Date(dto.scheduledEnd);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException('Vaqt formati noto\'g\'ri');
    }
    if (end <= start) {
      throw new BadRequestException('scheduledEnd scheduledStart dan katta bo\'lishi kerak');
    }
    if (start < new Date()) {
      throw new BadRequestException('O\'tgan vaqtga qabulni ko\'chirib bo\'lmaydi');
    }

    return this.executeInTransactionWithRetry(async (em) => {
      const overlap = await em
        .createQueryBuilder(Appointment, 'a')
        .where('a.doctorId = :doctorId', { doctorId: appointment.doctorId })
        .andWhere('a.id != :id', { id: appointment.id })
        .andWhere('a.status NOT IN (:...cancelledStatuses)', {
          cancelledStatuses: [AppointmentStatus.CANCELLED, AppointmentStatus.RESCHEDULED],
        })
        .andWhere('a.scheduledStart < :end AND a.scheduledEnd > :start', {
          start: dto.scheduledStart,
          end: dto.scheduledEnd,
        })
        .setLock('pessimistic_write')
        .getOne();

      if (overlap) {
        throw new ConflictException(
          'Bu yangi vaqt allaqachon band. Boshqa vaqtni tanlang.',
        );
      }

      appointment.scheduledStart = start;
      appointment.scheduledEnd = end;
      if (dto.notes) appointment.notes = dto.notes;

      const saved = await em.save(appointment);

      if ([UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN].includes(currentUser.role)) {
        const auditLog = em.create(AuditLog, {
          actorId: currentUserId,
          actorRole: currentUser.role,
          action: 'RESCHEDULE_APPOINTMENT',
          resource: 'appointments',
          resourceId: appointment.id,
          hospitalId: appointment.hospitalId,
        });
        await em.save(auditLog);
      }

      return saved;
    });
  }

  // ──────────────────────────────────────────────────────────
  // Ko'rish va IDOR himoyasi
  // ──────────────────────────────────────────────────────────

  /** Bemor o'z qabullarini ko'radi */
  async findMyAppointments(patientId: string): Promise<Appointment[]> {
    return this.appointmentRepo.find({
      where: { patientId },
      relations: { doctor: { user: true, specialty: true }, service: true },
      order: { scheduledStart: 'DESC', createdAt: 'DESC' },
    });
  }

  /** Shifokor o'z qabullarini ko'radi */
  async findDoctorAppointments(
    doctorId: string,
    currentUser: JwtUser,
    date?: string,
  ): Promise<Appointment[]> {
    const currentUserId = this.getUserId(currentUser);
    const targetDoctor = await this.doctorRepo.findOne({ where: { id: doctorId } });
    if (!targetDoctor) {
      throw new NotFoundException('Shifokor topilmadi');
    }

    if (currentUser.role === UserRole.DOCTOR) {
      const doctor = await this.doctorRepo.findOne({ where: { userId: currentUserId } });
      if (doctor && doctor.id !== doctorId) {
        throw new ForbiddenException('Shifokor faqat o\'z qabullarini ko\'ra oladi');
      }
    } else if (
      [UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.HOSPITAL_ADMIN].includes(currentUser.role) &&
      currentUser.hospitalId &&
      targetDoctor.hospitalId !== currentUser.hospitalId
    ) {
      throw new ForbiddenException('Boshqa klinika shifokorining qabullarini ko\'rish taqiqlanadi');
    }

    const qb = this.appointmentRepo
      .createQueryBuilder('a')
      .leftJoinAndSelect('a.patient', 'p')
      .leftJoinAndSelect('a.service', 's')
      .where('a.doctorId = :doctorId', { doctorId })
      .andWhere('a.status NOT IN (:...excluded)', {
        excluded: [AppointmentStatus.CANCELLED, AppointmentStatus.RESCHEDULED],
      });

    if (date) {
      qb.andWhere('DATE(COALESCE(a.scheduledStart, a.createdAt) AT TIME ZONE \'Asia/Tashkent\') = :date', { date });
    }

    return qb.orderBy('COALESCE(a.scheduledStart, a.createdAt)', 'ASC').getMany();
  }

  /** Registrator / Direktor / Klinika Admini — o'z klinikasi qabullari */
  async findAll(date?: string, currentUser?: JwtUser): Promise<Appointment[]> {
    const qb = this.appointmentRepo
      .createQueryBuilder('a')
      .leftJoinAndSelect('a.patient', 'p')
      .leftJoinAndSelect('a.doctor', 'd')
      .leftJoinAndSelect('d.user', 'du')
      .leftJoinAndSelect('d.specialty', 'ds')
      .leftJoinAndSelect('a.service', 's');

    if (currentUser && currentUser.role !== UserRole.SUPER_ADMIN && currentUser.hospitalId) {
      qb.andWhere('a.hospitalId = :hospitalId', { hospitalId: currentUser.hospitalId });
    }

    if (date) {
      qb.andWhere('DATE(COALESCE(a.scheduledStart, a.createdAt) AT TIME ZONE \'Asia/Tashkent\') = :date', { date });
    }

    return qb.orderBy('COALESCE(a.scheduledStart, a.createdAt)', 'ASC').getMany();
  }

  /** Yagona qabul — IDOR va klinika izolyatsiyasi tekshiruvi bilan */
  async findOne(id: string, currentUser?: JwtUser): Promise<Appointment> {
    const a = await this.appointmentRepo.findOne({
      where: { id },
      relations: {
        patient: true,
        doctor: { user: true, specialty: true },
        service: true,
      },
    });
    if (!a) throw new NotFoundException('Qabul topilmadi');

    if (currentUser) {
      const currentUserId = this.getUserId(currentUser);
      if (currentUser.role === UserRole.PATIENT) {
        if (a.patientId !== currentUserId) {
          throw new ForbiddenException('Siz bu qabul ma\'lumotini ko\'ra olmaysiz');
        }
      } else if (currentUser.role === UserRole.DOCTOR) {
        const isHisAppointment =
          a.doctor?.userId === currentUserId || a.doctorId === currentUserId;
        if (!isHisAppointment) {
          throw new ForbiddenException('Shifokor faqat o\'z qabullarini ko\'ra oladi');
        }
      } else if (
        [UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.HOSPITAL_ADMIN].includes(currentUser.role) &&
        currentUser.hospitalId &&
        a.hospitalId !== currentUser.hospitalId
      ) {
        throw new ForbiddenException('Boshqa klinika qabuliga kirish taqiqlanadi');
      }
    }

    return a;
  }

  // ──────────────────────────────────────────────────────────
  // Bekor qilish
  // ──────────────────────────────────────────────────────────

  async cancel(
    id: string,
    dto: CancelAppointmentDto,
    currentUser: JwtUser,
  ): Promise<Appointment> {
    const currentUserId = this.getUserId(currentUser);
    const appointment = await this.findOne(id, currentUser);

    const canCancel =
      appointment.patientId === currentUserId ||
      [UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN, UserRole.REGISTRAR].includes(currentUser.role);

    if (!canCancel) {
      throw new ForbiddenException('Siz bu qabulni bekor qila olmaysiz');
    }

    const nonCancellableStatuses = [
      AppointmentStatus.COMPLETED,
      AppointmentStatus.CANCELLED,
    ];
    if (nonCancellableStatuses.includes(appointment.status)) {
      throw new BadRequestException(
        `${appointment.status} holatidagi qabulni bekor qilib bo'lmaydi`,
      );
    }

    appointment.status = AppointmentStatus.CANCELLED;
    appointment.cancelReason = dto.cancelReason;
    const saved = await this.appointmentRepo.save(appointment);

    if ([UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN].includes(currentUser.role)) {
      const auditLog = this.auditLogRepo.create({
        actorId: currentUserId,
        actorRole: currentUser.role,
        action: 'CANCEL_APPOINTMENT',
        resource: 'appointments',
        resourceId: appointment.id,
        hospitalId: appointment.hospitalId,
      });
      await this.auditLogRepo.save(auditLog);
    }

    return saved;
  }
}
