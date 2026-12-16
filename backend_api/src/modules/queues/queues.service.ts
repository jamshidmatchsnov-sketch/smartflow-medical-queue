import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { DbContextService } from '../../database/db-context.service';
import { Queue } from './queue.entity';
import { QueueTicket } from './queue-ticket.entity';
import { QueueEvent } from './queue-event.entity';
import { Doctor } from '../doctors/doctor.entity';
import { Appointment } from '../appointments/appointment.entity';
import { User } from '../users/user.entity';
import { AuditLog } from '../admin/audit-log.entity';
import { Hospital } from '../admin/hospital.entity';
import { Service } from '../admin/service.entity';
import { OutboxService } from '../outbox/outbox.service';
import { QueuesGateway } from './queues.gateway';
import {
  QueueSnapshot,
  QueueSnapshotService,
  getTashkentDateString,
} from './queue-snapshot.service';
import { CheckInDto } from './dto/check-in.dto';
import { SkipTicketDto } from './dto/skip-ticket.dto';
import { UpdateQueueStatusDto } from './dto/update-queue-status.dto';
import { ReceptionWalkInDto } from './dto/reception-walk-in.dto';
import { normalizeUzPhone } from '../../common/utils/phone.util';
import {
  AppointmentStatus,
  AppointmentType,
  PaymentMethod,
  PaymentStatus,
  QueueStatus,
  TicketStatus,
  UserRole,
} from '../../common/enums';

export interface QueueActorUser {
  id?: string;
  sub?: string;
  role: UserRole;
  hospitalId?: string;
}

@Injectable()
export class QueuesService {
  private readonly logger = new Logger(QueuesService.name);

  constructor(
    @InjectRepository(Queue)
    private readonly queueRepoFallback: Repository<Queue>,
    @InjectRepository(QueueTicket)
    private readonly ticketRepoFallback: Repository<QueueTicket>,
    @InjectRepository(QueueEvent)
    private readonly eventRepoFallback: Repository<QueueEvent>,
    @InjectRepository(Doctor)
    private readonly doctorRepoFallback: Repository<Doctor>,
    @InjectRepository(Appointment)
    private readonly appointmentRepoFallback: Repository<Appointment>,
    @InjectRepository(User)
    private readonly userRepoFallback: Repository<User>,
    private readonly snapshotService: QueueSnapshotService,
    private readonly outboxService: OutboxService,
    private readonly queuesGateway: QueuesGateway,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private get queueRepo(): Repository<Queue> {
    return this.dbContext ? this.dbContext.getRepository(Queue, this.queueRepoFallback) : this.queueRepoFallback;
  }

  private get ticketRepo(): Repository<QueueTicket> {
    return this.dbContext ? this.dbContext.getRepository(QueueTicket, this.ticketRepoFallback) : this.ticketRepoFallback;
  }

  private get eventRepo(): Repository<QueueEvent> {
    return this.dbContext ? this.dbContext.getRepository(QueueEvent, this.eventRepoFallback) : this.eventRepoFallback;
  }

  private get doctorRepo(): Repository<Doctor> {
    return this.dbContext ? this.dbContext.getRepository(Doctor, this.doctorRepoFallback) : this.doctorRepoFallback;
  }

  private get appointmentRepo(): Repository<Appointment> {
    return this.dbContext ? this.dbContext.getRepository(Appointment, this.appointmentRepoFallback) : this.appointmentRepoFallback;
  }

  private get userRepo(): Repository<User> {
    return this.dbContext ? this.dbContext.getRepository(User, this.userRepoFallback) : this.userRepoFallback;
  }

  private runTransaction<T>(fn: (em: EntityManager) => Promise<T>): Promise<T> {
    if (this.dbContext) {
      return this.dbContext.runInTransaction(fn);
    }
    return this.dataSource.transaction(fn);
  }

  private getUserId(user: QueueActorUser): string {
    return user.id || user.sub || '';
  }

  private async ensureDoctorAuthorization(
    queue: Queue,
    currentUser: QueueActorUser,
  ): Promise<void> {
    if (currentUser.role === UserRole.DOCTOR) {
      const doctor = await this.doctorRepo.findOne({
        where: { userId: this.getUserId(currentUser) },
      });
      if (!doctor || doctor.id !== queue.doctorId) {
        throw new ForbiddenException('Shifokor faqat o\'z navbatini boshqara oladi');
      }
    } else if (
      [UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.HOSPITAL_ADMIN].includes(currentUser.role) &&
      currentUser.hospitalId &&
      currentUser.hospitalId !== queue.hospitalId
    ) {
      throw new ForbiddenException('Boshqa klinika navbatiga kirish taqiqlanadi');
    }
  }

  /**
   * Shifokorning ko'rsatilgan kun (default: bugun Tashkent vaqti) uchun navbatini olish yoki yaratish
   */
  async getOrCreateDoctorQueue(doctorId: string, serviceDate?: string): Promise<Queue> {
    const targetDate = serviceDate || getTashkentDateString();
    const doctor = await this.doctorRepo.findOne({ where: { id: doctorId, isActive: true } });
    if (!doctor) {
      throw new NotFoundException('Shifokor topilmadi');
    }

    let queue = await this.queueRepo.findOne({
      where: { doctorId, serviceDate: targetDate },
    });

    if (!queue) {
      if (this.dbContext) {
        await this.dbContext.query(
          `SELECT ensure_doctor_queue($1, $2::date)`,
          [doctor.id, targetDate],
        );
      } else {
        await this.dataSource.query(
          `INSERT INTO queues (hospital_id, doctor_id, service_date, status)
           VALUES ($1, $2, $3, 'ACTIVE')
           ON CONFLICT (doctor_id, service_date) DO NOTHING`,
          [doctor.hospitalId, doctor.id, targetDate],
        );
      }
      queue = await this.queueRepo.findOne({
        where: { doctorId, serviceDate: targetDate },
      });
    }

    if (!queue) {
      throw new NotFoundException('Navbat yaratishda xatolik yuz berdi');
    }
    return queue;
  }

  async getQueueSnapshot(queueId: string, currentUser: QueueActorUser): Promise<QueueSnapshot> {
    const queue = await this.queueRepo.findOne({ where: { id: queueId } });
    if (!queue) {
      throw new NotFoundException('Navbat topilmadi');
    }
    await this.ensureDoctorAuthorization(queue, currentUser);
    return this.snapshotService.getSnapshot(queue.id, currentUser);
  }

  async getDoctorQueueSnapshot(
    doctorId: string,
    currentUser: QueueActorUser,
    date?: string,
  ): Promise<QueueSnapshot> {
    const queue = await this.getOrCreateDoctorQueue(doctorId, date);
    await this.ensureDoctorAuthorization(queue, currentUser);
    return this.snapshotService.getSnapshot(queue.id, currentUser);
  }

  async getTodayQueuesForUser(
    currentUser: QueueActorUser,
    doctorId?: string,
    date?: string,
  ): Promise<QueueSnapshot[]> {
    const targetDate = date || getTashkentDateString();
    const userId = this.getUserId(currentUser);

    if (currentUser.role === UserRole.DOCTOR) {
      const doctor = await this.doctorRepo.findOne({ where: { userId } });
      if (!doctor) return [];
      const queue = await this.getOrCreateDoctorQueue(doctor.id, targetDate);
      return [await this.snapshotService.getSnapshot(queue.id, currentUser)];
    }

    if (currentUser.role === UserRole.PATIENT) {
      return this.getMyActiveQueues(userId, targetDate);
    }

    // REGISTRAR / HOSPITAL_ADMIN / SUPER_ADMIN
    if (doctorId) {
      const queue = await this.getOrCreateDoctorQueue(doctorId, targetDate);
      await this.ensureDoctorAuthorization(queue, currentUser);
      return [await this.snapshotService.getSnapshot(queue.id, currentUser)];
    }

    const whereClause: { isActive: boolean; hospitalId?: string } = { isActive: true };
    if (currentUser.role !== UserRole.SUPER_ADMIN && currentUser.hospitalId) {
      whereClause.hospitalId = currentUser.hospitalId;
    }

    const doctors = await this.doctorRepo.find({
      where: whereClause,
      order: { roomNumber: 'ASC' },
    });

    const snapshots: QueueSnapshot[] = [];
    for (const doc of doctors) {
      const queue = await this.getOrCreateDoctorQueue(doc.id, targetDate);
      snapshots.push(await this.snapshotService.getSnapshot(queue.id, currentUser));
    }
    return snapshots;
  }

  async getMyActiveQueues(patientId: string, date?: string): Promise<QueueSnapshot[]> {
    const targetDate = date || getTashkentDateString();
    const tickets = await this.ticketRepo
      .createQueryBuilder('t')
      .innerJoinAndSelect('t.queue', 'q')
      .where('t.patientId = :patientId', { patientId })
      .andWhere('q.serviceDate = :targetDate', { targetDate })
      .andWhere('t.status IN (:...statuses)', {
        statuses: [
          TicketStatus.WAITING,
          TicketStatus.CALLED,
          TicketStatus.IN_PROGRESS,
          TicketStatus.SKIPPED,
        ],
      })
      .orderBy('t.createdAt', 'DESC')
      .getMany();

    const seenQueueIds = new Set<string>();
    const snapshots: QueueSnapshot[] = [];
    for (const ticket of tickets) {
      if (seenQueueIds.has(ticket.queueId)) continue;
      seenQueueIds.add(ticket.queueId);
      snapshots.push(
        await this.snapshotService.getSnapshot(ticket.queueId, {
          id: patientId,
          role: UserRole.PATIENT,
        }),
      );
    }
    return snapshots;
  }

  // ──────────────────────────────────────────────────────────
  // 1. Check-in (yangi navbat chiptasi yoki CALLED grace-period check-in)
  // ──────────────────────────────────────────────────────────

  async checkIn(
    queueId: string,
    dto: CheckInDto,
    currentUser: QueueActorUser,
  ): Promise<{ ticket: QueueTicket; snapshot: QueueSnapshot; checkedInCall?: boolean }> {
    const currentUserId = this.getUserId(currentUser);

    if (dto.idempotencyKey) {
      const existing = await this.ticketRepo.findOne({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        const snapshot = await this.snapshotService.getSnapshot(existing.queueId, currentUser);
        return { ticket: existing, snapshot };
      }
    }

    const result = await this.runTransaction(async (em) => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [queueId]);
      const queue = await em.findOne(Queue, {
        where: { id: queueId },
        relations: { doctor: { user: true } },
      });
      if (!queue) throw new NotFoundException('Navbat topilmadi');

      if (currentUser.role === UserRole.DOCTOR) {
        if (queue.doctor?.userId !== currentUserId) {
          throw new ForbiddenException('Shifokor faqat o\'z navbatida check-in qila oladi');
        }
      } else if (
        [UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN].includes(currentUser.role) &&
        currentUser.hospitalId &&
        currentUser.hospitalId !== queue.hospitalId
      ) {
        throw new ForbiddenException('Boshqa klinika navbatida check-in qilish taqiqlanadi');
      }

      if (currentUser.role === UserRole.PATIENT && dto.patientId && dto.patientId !== currentUserId) {
        throw new ForbiddenException('Boshqa bemor nomidan check-in qilish taqiqlanadi');
      }

      // Case A: CALLED holatidagi ticket grace period ichida kelganini tasdiqlash
      let calledTicket: QueueTicket | null = null;
      if (dto.ticketId) {
        calledTicket = await em.findOne(QueueTicket, {
          where: { id: dto.ticketId, queueId },
          lock: { mode: 'pessimistic_write' },
        });
      } else if (dto.appointmentId) {
        calledTicket = await em.findOne(QueueTicket, {
          where: { appointmentId: dto.appointmentId, queueId, status: TicketStatus.CALLED },
          lock: { mode: 'pessimistic_write' },
        });
      } else if (currentUser.role === UserRole.PATIENT) {
        calledTicket = await em.findOne(QueueTicket, {
          where: { queueId, patientId: currentUserId, status: TicketStatus.CALLED },
          lock: { mode: 'pessimistic_write' },
        });
      } else if (dto.patientId) {
        calledTicket = await em.findOne(QueueTicket, {
          where: { queueId, patientId: dto.patientId, status: TicketStatus.CALLED },
          lock: { mode: 'pessimistic_write' },
        });
      }

      if (calledTicket && calledTicket.status === TicketStatus.CALLED) {
        if (currentUser.role === UserRole.PATIENT && calledTicket.patientId !== currentUserId) {
          throw new ForbiddenException('Siz boshqa bemorning chiptasini tasdiqlay olmaysiz');
        }
        calledTicket.checkedInAt = new Date();
        const saved = await em.save(calledTicket);

        await em.save(
          em.create(QueueEvent, {
            queueId,
            hospitalId: queue.hospitalId,
            ticketId: saved.id,
            actorId: currentUserId,
            eventType: 'TICKET_CHECKED_IN',
            oldPosition: saved.position,
            newPosition: saved.position,
            oldStatus: TicketStatus.CALLED,
            newStatus: TicketStatus.CALLED,
            payload: { checkedInAt: saved.checkedInAt?.toISOString() },
          }),
        );

        return { ticket: saved, checkedInCall: true, doctorName: queue.doctor?.user?.fullName || '' };
      }

      if (dto.ticketId && calledTicket) {
        throw new BadRequestException(
          `${calledTicket.status} holatidagi chipta uchun qayta check-in mumkin emas`,
        );
      }

      if (queue.status === QueueStatus.COMPLETED) {
        throw new BadRequestException('Bugungi navbat yakunlangan');
      }

      // Case B: Oldindan band qilingan qabul (BOOKED) yoki yangi WALK_IN navbatga qo'shish
      let appointment: Appointment | null = null;
      let targetPatientId =
        currentUser.role === UserRole.PATIENT ? currentUserId : dto.patientId || '';

      if (dto.appointmentId) {
        appointment = await em.findOne(Appointment, {
          where: { id: dto.appointmentId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!appointment) {
          throw new NotFoundException('Qabul topilmadi');
        }
        if (appointment.doctorId !== queue.doctorId) {
          throw new BadRequestException('Qabul ushbu shifokorga tegishli emas');
        }
        if (
          currentUser.role === UserRole.PATIENT &&
          appointment.patientId !== currentUserId
        ) {
          throw new ForbiddenException('Siz boshqa bemorning qabulini check-in qila olmaysiz');
        }
        if (
          [
            AppointmentStatus.CANCELLED,
            AppointmentStatus.RESCHEDULED,
            AppointmentStatus.COMPLETED,
          ].includes(appointment.status)
        ) {
          throw new BadRequestException(
            `${appointment.status} holatidagi qabulni navbatga qo'shib bo'lmaydi`,
          );
        }
        targetPatientId = appointment.patientId;
      }

      if (!targetPatientId) {
        throw new BadRequestException('patientId yoki appointmentId kiritilishi shart');
      }

      const patient = await em.findOne(User, { where: { id: targetPatientId } });
      if (!patient) {
        throw new NotFoundException('Bemor topilmadi');
      }

      const existingActive = await em
        .createQueryBuilder(QueueTicket, 't')
        .where('t.queueId = :queueId', { queueId })
        .andWhere('t.patientId = :patientId', { patientId: targetPatientId })
        .andWhere('t.status IN (:...statuses)', {
          statuses: [TicketStatus.WAITING, TicketStatus.CALLED, TicketStatus.IN_PROGRESS],
        })
        .getOne();

      if (existingActive) {
        throw new ConflictException('Bemorda ushbu navbatda faol chipta allaqachon mavjud');
      }

      if (!appointment) {
        appointment = await em.save(
          em.create(Appointment, {
            hospitalId: queue.hospitalId,
            patientId: targetPatientId,
            doctorId: queue.doctorId,
            serviceId: dto.serviceId,
            type: AppointmentType.WALK_IN_QUEUE,
            status: AppointmentStatus.WAITING,
            notes: dto.notes,
            createdBy: currentUserId,
          }),
        );
      } else {
        appointment.status = AppointmentStatus.WAITING;
        await em.save(appointment);
      }

      const maxRow = await em.query(
        `SELECT get_queue_next_position($1) AS next_pos`,
        [queueId],
      );
      const nextPosition = Number(maxRow[0]?.next_pos || 1);

      const ticket = await em.save(
        em.create(QueueTicket, {
          queueId,
          hospitalId: queue.hospitalId,
          appointmentId: appointment.id,
          patientId: targetPatientId,
          position: nextPosition,
          status: TicketStatus.WAITING,
          checkedInAt: new Date(),
          idempotencyKey: dto.idempotencyKey,
        }),
      );

      await em.save(
        em.create(QueueEvent, {
          queueId,
          hospitalId: queue.hospitalId,
          ticketId: ticket.id,
          actorId: currentUserId,
          eventType: 'TICKET_CREATED',
          newPosition: nextPosition,
          newStatus: TicketStatus.WAITING,
          payload: {
            appointmentId: appointment.id,
            type: appointment.type,
          },
        }),
      );

      if ([UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN, UserRole.DOCTOR].includes(currentUser.role)) {
        await em.save(
          em.create(AuditLog, {
            actorId: currentUserId,
            actorRole: currentUser.role,
            action: 'QUEUE_CHECK_IN',
            resource: 'queue_tickets',
            resourceId: ticket.id,
            hospitalId: queue.hospitalId,
          }),
        );
      }

      await this.outboxService.createEvent(
        'queue_ticket',
        ticket.id,
        'QUEUE_JOINED',
        {
          userId: targetPatientId,
          queueId,
          ticketId: ticket.id,
          position: nextPosition,
          roomNumber: queue.doctor?.roomNumber,
        },
        em,
        queue.hospitalId,
      );

      return {
        ticket,
        checkedInCall: false,
        appointment,
        doctorName: queue.doctor?.user?.fullName || '',
      };
    });

    const snapshot = await this.snapshotService.getSnapshot(queueId, currentUser);

    this.queuesGateway.emitTicketUpdated(queueId, result.ticket.patientId, {
      queueId,
      ticketId: result.ticket.id,
      status: result.ticket.status,
      position: result.ticket.position,
    });
    if (result.appointment) {
      this.queuesGateway.emitAppointmentUpdated(result.ticket.patientId, queueId, {
        appointmentId: result.appointment.id,
        status: result.appointment.status,
        scheduledStart: result.appointment.scheduledStart,
      });
    }
    await this.queuesGateway.broadcastQueueSnapshot(queueId, snapshot.hospitalId);

    return {
      ticket: result.ticket,
      snapshot,
      checkedInCall: result.checkedInCall,
    };
  }

  // ──────────────────────────────────────────────────────────
  // 2. Keyingi bemorni chaqirish (call-next)
  // ──────────────────────────────────────────────────────────

  async callNext(
    queueId: string,
    currentUser: QueueActorUser,
  ): Promise<{ ticket: QueueTicket; snapshot: QueueSnapshot }> {
    const currentUserId = this.getUserId(currentUser);

    const result = await this.runTransaction(async (em) => {
      await em.query(`SELECT id FROM queues WHERE id = $1 FOR UPDATE`, [queueId]);
      const queue = await em.findOne(Queue, {
        where: { id: queueId },
        relations: { doctor: { user: true } },
      });
      if (!queue) throw new NotFoundException('Navbat topilmadi');
      await this.ensureDoctorAuthorization(queue, currentUser);

      if (queue.status === QueueStatus.PAUSED) {
        throw new BadRequestException('Navbat tanaffusda (PAUSED). Avval davom ettiring.');
      }
      if (queue.status === QueueStatus.COMPLETED) {
        throw new BadRequestException('Bugungi navbat yakunlangan');
      }

      const activeInProgress = await em.findOne(QueueTicket, {
        where: { queueId, status: TicketStatus.IN_PROGRESS },
      });
      if (activeInProgress) {
        throw new ConflictException('Avval joriy ko\'rikdagi bemorni yakunlang');
      }

      const activeCalled = await em.findOne(QueueTicket, {
        where: { queueId, status: TicketStatus.CALLED },
      });
      if (activeCalled) {
        throw new ConflictException(
          'Hozir chaqirilgan bemor bor. Uni boshlang yoki o\'tkazib yuboring.',
        );
      }

      const nextTicket = await em
        .createQueryBuilder(QueueTicket, 't')
        .where('t.queueId = :queueId', { queueId })
        .andWhere('t.status = :status', { status: TicketStatus.WAITING })
        .andWhere('t.position > 0')
        .orderBy('t.position', 'ASC')
        .setLock('pessimistic_write')
        .getOne();

      if (!nextTicket) {
        throw new NotFoundException('Navbatda kutayotgan bemor yo\'q');
      }

      const now = new Date();
      nextTicket.status = TicketStatus.CALLED;
      nextTicket.calledAt = now;
      const saved = await em.save(nextTicket);

      let appointment: Appointment | null = null;
      if (saved.appointmentId) {
        appointment = await em.findOne(Appointment, { where: { id: saved.appointmentId } });
        if (appointment) {
          appointment.status = AppointmentStatus.CALLED;
          await em.save(appointment);
        }
      }

      await em.save(
        em.create(QueueEvent, {
          queueId,
          hospitalId: queue.hospitalId,
          ticketId: saved.id,
          actorId: currentUserId,
          eventType: 'TICKET_CALLED',
          oldPosition: saved.position,
          newPosition: saved.position,
          oldStatus: TicketStatus.WAITING,
          newStatus: TicketStatus.CALLED,
          payload: { calledAt: now.toISOString() },
        }),
      );

      await this.outboxService.createEvent(
        'queue_ticket',
        saved.id,
        'QUEUE_PATIENT_CALLED',
        {
          userId: saved.patientId,
          queueId,
          ticketId: saved.id,
          position: saved.position,
          roomNumber: queue.doctor?.roomNumber,
          doctorName: queue.doctor?.user?.fullName || '',
        },
        em,
        queue.hospitalId,
      );

      return {
        ticket: saved,
        appointment,
        roomNumber: queue.doctor?.roomNumber,
        doctorName: queue.doctor?.user?.fullName || '',
      };
    });

    const snapshot = await this.snapshotService.getSnapshot(queueId, currentUser);

    this.queuesGateway.emitPatientCalled(result.ticket.patientId, queueId, {
      queueId,
      ticketId: result.ticket.id,
      position: result.ticket.position,
      roomNumber: result.roomNumber,
      doctorName: result.doctorName,
    });
    this.queuesGateway.emitTicketUpdated(queueId, result.ticket.patientId, {
      queueId,
      ticketId: result.ticket.id,
      status: result.ticket.status,
      position: result.ticket.position,
    });
    if (result.appointment) {
      this.queuesGateway.emitAppointmentUpdated(result.ticket.patientId, queueId, {
        appointmentId: result.appointment.id,
        status: result.appointment.status,
        scheduledStart: result.appointment.scheduledStart,
      });
    }
    await this.queuesGateway.broadcastQueueSnapshot(queueId, snapshot.hospitalId);

    return { ticket: result.ticket, snapshot };
  }

  // ──────────────────────────────────────────────────────────
  // 3. Qabulni boshlash (IN_PROGRESS) va yakunlash (COMPLETED)
  // ──────────────────────────────────────────────────────────

  async startTicket(
    queueId: string,
    ticketId: string,
    currentUser: QueueActorUser,
  ): Promise<{ ticket: QueueTicket; snapshot: QueueSnapshot }> {
    const currentUserId = this.getUserId(currentUser);

    const result = await this.runTransaction(async (em) => {
      await em.query(`SELECT id FROM queues WHERE id = $1 FOR UPDATE`, [queueId]);
      const queue = await em.findOne(Queue, { where: { id: queueId } });
      if (!queue) throw new NotFoundException('Navbat topilmadi');
      await this.ensureDoctorAuthorization(queue, currentUser);

      const ticket = await em.findOne(QueueTicket, {
        where: { id: ticketId, queueId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!ticket) throw new NotFoundException('Navbat chiptasi topilmadi');

      if (![TicketStatus.CALLED, TicketStatus.WAITING].includes(ticket.status)) {
        throw new BadRequestException(
          `${ticket.status} holatidagi chiptani boshlab bo'lmaydi`,
        );
      }

      const activeInProgress = await em.findOne(QueueTicket, {
        where: { queueId, status: TicketStatus.IN_PROGRESS },
      });
      if (activeInProgress && activeInProgress.id !== ticket.id) {
        throw new ConflictException('Boshqa bemor ko\'rigi hali yakunlanmagan');
      }

      const oldStatus = ticket.status;
      ticket.status = TicketStatus.IN_PROGRESS;
      if (!ticket.checkedInAt || (ticket.calledAt && ticket.checkedInAt < ticket.calledAt)) {
        ticket.checkedInAt = new Date();
      }
      const saved = await em.save(ticket);

      let appointment: Appointment | null = null;
      if (saved.appointmentId) {
        appointment = await em.findOne(Appointment, { where: { id: saved.appointmentId } });
        if (appointment) {
          appointment.status = AppointmentStatus.IN_PROGRESS;
          await em.save(appointment);
        }
      }

      await em.save(
        em.create(QueueEvent, {
          queueId,
          hospitalId: queue.hospitalId,
          ticketId: saved.id,
          actorId: currentUserId,
          eventType: 'TICKET_STARTED',
          oldPosition: saved.position,
          newPosition: saved.position,
          oldStatus,
          newStatus: TicketStatus.IN_PROGRESS,
        }),
      );

      return { ticket: saved, appointment };
    });

    const snapshot = await this.snapshotService.getSnapshot(queueId, currentUser);
    this.queuesGateway.emitTicketUpdated(queueId, result.ticket.patientId, {
      queueId,
      ticketId: result.ticket.id,
      status: result.ticket.status,
      position: result.ticket.position,
    });
    if (result.appointment) {
      this.queuesGateway.emitAppointmentUpdated(result.ticket.patientId, queueId, {
        appointmentId: result.appointment.id,
        status: result.appointment.status,
        scheduledStart: result.appointment.scheduledStart,
      });
    }
    await this.queuesGateway.broadcastQueueSnapshot(queueId, snapshot.hospitalId);

    return { ticket: result.ticket, snapshot };
  }

  async completeTicket(
    queueId: string,
    ticketId: string,
    currentUser: QueueActorUser,
  ): Promise<{ ticket: QueueTicket; snapshot: QueueSnapshot }> {
    const currentUserId = this.getUserId(currentUser);

    const result = await this.runTransaction(async (em) => {
      await em.query(`SELECT id FROM queues WHERE id = $1 FOR UPDATE`, [queueId]);
      const queue = await em.findOne(Queue, { where: { id: queueId } });
      if (!queue) throw new NotFoundException('Navbat topilmadi');
      await this.ensureDoctorAuthorization(queue, currentUser);

      const ticket = await em.findOne(QueueTicket, {
        where: { id: ticketId, queueId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!ticket) throw new NotFoundException('Navbat chiptasi topilmadi');

      if (![TicketStatus.IN_PROGRESS, TicketStatus.CALLED].includes(ticket.status)) {
        throw new BadRequestException(
          `${ticket.status} holatidagi chiptani yakunlab bo'lmaydi`,
        );
      }

      const oldStatus = ticket.status;
      ticket.status = TicketStatus.COMPLETED;
      ticket.completedAt = new Date();
      const saved = await em.save(ticket);

      let appointment: Appointment | null = null;
      if (saved.appointmentId) {
        appointment = await em.findOne(Appointment, { where: { id: saved.appointmentId } });
        if (appointment) {
          appointment.status = AppointmentStatus.COMPLETED;
          await em.save(appointment);
        }
      }

      await em.save(
        em.create(QueueEvent, {
          queueId,
          hospitalId: queue.hospitalId,
          ticketId: saved.id,
          actorId: currentUserId,
          eventType: 'TICKET_COMPLETED',
          oldPosition: saved.position,
          newPosition: saved.position,
          oldStatus,
          newStatus: TicketStatus.COMPLETED,
        }),
      );

      return { ticket: saved, appointment };
    });

    const snapshot = await this.snapshotService.getSnapshot(queueId, currentUser);
    this.queuesGateway.emitTicketUpdated(queueId, result.ticket.patientId, {
      queueId,
      ticketId: result.ticket.id,
      status: result.ticket.status,
      position: result.ticket.position,
    });
    if (result.appointment) {
      this.queuesGateway.emitAppointmentUpdated(result.ticket.patientId, queueId, {
        appointmentId: result.appointment.id,
        status: result.appointment.status,
        scheduledStart: result.appointment.scheduledStart,
      });
    }
    await this.queuesGateway.broadcastQueueSnapshot(queueId, snapshot.hospitalId);

    return { ticket: result.ticket, snapshot };
  }

  // ──────────────────────────────────────────────────────────
  // 4. Kechikkan bemorni o'tkazib yuborish (Skip + Shift + Requeue)
  // ──────────────────────────────────────────────────────────

  async skipTicket(
    queueId: string,
    ticketId: string,
    dto: SkipTicketDto,
    currentUser: QueueActorUser | null,
    isWorker = false,
  ): Promise<{
    ticket: QueueTicket;
    snapshot: QueueSnapshot;
    idempotent: boolean;
    abortedBecauseCheckedIn?: boolean;
  }> {
    const actorId = currentUser ? this.getUserId(currentUser) : undefined;
    const maxAutoRequeue = this.configService.get<number>('QUEUE_MAX_AUTO_REQUEUE', 2);
    const defaultAutoRequeue =
      String(this.configService.get<string>('QUEUE_AUTO_REQUEUE', 'true')) !== 'false';

    const txResult = await this.runTransaction(async (em) => {
      await em.query(`SELECT id FROM queues WHERE id = $1 FOR UPDATE`, [queueId]);
      const queue = await em.findOne(Queue, {
        where: { id: queueId },
        relations: { doctor: { user: true } },
      });
      if (!queue) throw new NotFoundException('Navbat topilmadi');
      if (currentUser) {
        await this.ensureDoctorAuthorization(queue, currentUser);
      }

      // AT-03: Idempotency tekshiruvi — bir xil skip event ikkinchi marta navbatni o'zgartirmaydi
      if (dto.idempotencyKey) {
        const existingEvent = await em
          .createQueryBuilder(QueueEvent, 'e')
          .where('e.queueId = :queueId', { queueId })
          .andWhere("e.payload->>'idempotencyKey' = :key", { key: dto.idempotencyKey })
          .getOne();

        if (existingEvent) {
          const existingTicket = await em.findOne(QueueTicket, { where: { id: ticketId } });
          return {
            idempotent: true,
            abortedBecauseCheckedIn: false,
            ticket: existingTicket!,
            changedTickets: [],
            appointment: null as Appointment | null,
          };
        }
      }

      const ticket = await em.findOne(QueueTicket, {
        where: { id: ticketId, queueId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!ticket) throw new NotFoundException('Navbat chiptasi topilmadi');

      if (ticket.status !== TicketStatus.CALLED) {
        throw new BadRequestException(
          'Faqat CALLED holatidagi chipta o\'tkazib yuborilishi mumkin',
        );
      }

      // AT-04: Grace period ichida check-in qilingan bemor worker tomonidan skip qilinmaydi
      if (
        isWorker &&
        ticket.checkedInAt &&
        ticket.calledAt &&
        ticket.checkedInAt.getTime() >= ticket.calledAt.getTime()
      ) {
        return {
          idempotent: false,
          abortedBecauseCheckedIn: true,
          ticket,
          changedTickets: [],
          appointment: null as Appointment | null,
        };
      }

      const oldPosition = ticket.position;

      // Keyingi barcha WAITING chiptalarni qulflash (position > oldPosition)
      const waitingAfter = await em
        .createQueryBuilder(QueueTicket, 't')
        .where('t.queueId = :queueId', { queueId })
        .andWhere('t.status = :status', { status: TicketStatus.WAITING })
        .andWhere('t.position > :oldPos', { oldPos: oldPosition })
        .orderBy('t.position', 'ASC')
        .setLock('pessimistic_write')
        .getMany();

      // Collision-free vaqtinchalik manfiy pozitsiyalarga o'tkazish (SMALLINT doirasida)
      const tempOffset = 10000;
      await em.query(`UPDATE queue_tickets SET position = $1 WHERE id = $2`, [
        -(tempOffset + oldPosition),
        ticket.id,
      ]);

      for (const w of waitingAfter) {
        await em.query(`UPDATE queue_tickets SET position = $1 WHERE id = $2`, [
          -(tempOffset + w.position),
          w.id,
        ]);
      }

      const changedTickets: Array<{
        ticketId: string;
        patientId: string;
        oldPosition: number;
        newPosition: number | null;
        status: string;
      }> = [];

      // 12..18 -> 11..17 ga bir o'rin oldinga siljitish
      for (const w of waitingAfter) {
        const oldWPos = w.position;
        const newWPos = oldWPos - 1;
        await em.query(
          `UPDATE queue_tickets SET position = $1, updated_at = now() WHERE id = $2`,
          [newWPos, w.id],
        );
        changedTickets.push({
          ticketId: w.id,
          patientId: w.patientId,
          oldPosition: oldWPos,
          newPosition: newWPos,
          status: TicketStatus.WAITING,
        });
      }

      const shouldAutoRequeue =
        (dto.autoRequeue ?? defaultAutoRequeue) && ticket.skipCount < maxAutoRequeue;

      let finalPosition: number;
      let finalStatus: TicketStatus;
      let eventType: string;

      if (shouldAutoRequeue) {
        const maxPosRow = await em.query(
          `SELECT COALESCE(MAX(position), 0) AS max_pos
           FROM queue_tickets
           WHERE queue_id = $1 AND id <> $2 AND position > 0`,
          [queueId, ticket.id],
        );
        const highestRemaining = Number(maxPosRow[0]?.max_pos || 0);
        finalPosition = highestRemaining + 1;
        finalStatus = TicketStatus.WAITING;
        eventType = 'TICKET_SKIPPED_REQUEUED';

        await em.query(
          `UPDATE queue_tickets
           SET position = $1,
               status = $2,
               called_at = NULL,
               skip_count = skip_count + 1,
               updated_at = now()
           WHERE id = $3`,
          [finalPosition, finalStatus, ticket.id],
        );
      } else {
        const minNegRow = await em.query(
          `SELECT COALESCE(MIN(position), 0) AS min_pos
           FROM queue_tickets
           WHERE queue_id = $1 AND id <> $2 AND position < 0 AND position > -9000`,
          [queueId, ticket.id],
        );
        const minNeg = Number(minNegRow[0]?.min_pos || 0);
        finalPosition = minNeg < 0 ? minNeg - 1 : -1;
        finalStatus = TicketStatus.SKIPPED;
        eventType = 'TICKET_SKIPPED';

        await em.query(
          `UPDATE queue_tickets
           SET position = $1,
               status = $2,
               skip_count = skip_count + 1,
               updated_at = now()
           WHERE id = $3`,
          [finalPosition, finalStatus, ticket.id],
        );
      }

      const updatedTicket = await em.findOneOrFail(QueueTicket, {
        where: { id: ticket.id },
      });

      changedTickets.push({
        ticketId: updatedTicket.id,
        patientId: updatedTicket.patientId,
        oldPosition,
        newPosition: shouldAutoRequeue ? finalPosition : null,
        status: finalStatus,
      });

      let appointment: Appointment | null = null;
      if (updatedTicket.appointmentId) {
        appointment = await em.findOne(Appointment, {
          where: { id: updatedTicket.appointmentId },
        });
        if (appointment) {
          appointment.status = shouldAutoRequeue
            ? AppointmentStatus.WAITING
            : AppointmentStatus.SKIPPED;
          await em.save(appointment);
        }
      }

      await em.save(
        em.create(QueueEvent, {
          queueId,
          hospitalId: queue.hospitalId,
          ticketId: updatedTicket.id,
          actorId,
          eventType,
          oldPosition,
          newPosition: shouldAutoRequeue ? finalPosition : undefined,
          oldStatus: TicketStatus.CALLED,
          newStatus: finalStatus,
          payload: {
            reason: dto.reason || (isWorker ? 'Grace period tugadi' : 'Bemor chaqiruvga kelmadi'),
            autoRequeued: shouldAutoRequeue,
            idempotencyKey: dto.idempotencyKey,
            skipCount: updatedTicket.skipCount,
            isWorker,
          },
        }),
      );

      if (actorId && currentUser) {
        await em.save(
          em.create(AuditLog, {
            actorId,
            actorRole: currentUser.role,
            action: eventType,
            resource: 'queue_tickets',
            resourceId: updatedTicket.id,
            hospitalId: queue.hospitalId,
          }),
        );
      }

      await this.outboxService.createEvent(
        'queue_ticket',
        updatedTicket.id,
        eventType,
        {
          userId: updatedTicket.patientId,
          queueId,
          ticketId: updatedTicket.id,
          position: shouldAutoRequeue ? finalPosition : null,
          roomNumber: queue.doctor?.roomNumber,
        },
        em,
        queue.hospitalId,
      );

      return {
        idempotent: false,
        abortedBecauseCheckedIn: false,
        ticket: updatedTicket,
        changedTickets,
        appointment,
      };
    });

    const snapshot = await this.snapshotService.getSnapshot(
      queueId,
      currentUser || { role: UserRole.SUPER_ADMIN },
    );

    if (!txResult.idempotent && !txResult.abortedBecauseCheckedIn) {
      this.queuesGateway.emitQueueReordered(
        queueId,
        txResult.changedTickets.map((c) => ({
          ticketId: c.ticketId,
          oldPosition: c.oldPosition,
          newPosition: c.newPosition,
          status: c.status,
        })),
      );
      for (const c of txResult.changedTickets) {
        this.queuesGateway.emitTicketUpdated(queueId, c.patientId, {
          queueId,
          ticketId: c.ticketId,
          status: c.status as TicketStatus,
          position: c.newPosition ?? -1,
        });
      }
      if (txResult.appointment) {
        this.queuesGateway.emitAppointmentUpdated(txResult.ticket.patientId, queueId, {
          appointmentId: txResult.appointment.id,
          status: txResult.appointment.status,
          scheduledStart: txResult.appointment.scheduledStart,
        });
      }
      await this.queuesGateway.broadcastQueueSnapshot(queueId, snapshot.hospitalId);
    }

    return {
      ticket: txResult.ticket,
      snapshot,
      idempotent: txResult.idempotent,
      abortedBecauseCheckedIn: txResult.abortedBecauseCheckedIn,
    };
  }

  // ──────────────────────────────────────────────────────────
  // 5. SKIPPED chiptani navbat oxiriga qayta qo'shish (Requeue)
  // ──────────────────────────────────────────────────────────

  async requeueTicket(
    queueId: string,
    ticketId: string,
    currentUser: QueueActorUser,
  ): Promise<{ ticket: QueueTicket; snapshot: QueueSnapshot }> {
    const currentUserId = this.getUserId(currentUser);

    const result = await this.runTransaction(async (em) => {
      await em.query(`SELECT id FROM queues WHERE id = $1 FOR UPDATE`, [queueId]);
      const queue = await em.findOne(Queue, {
        where: { id: queueId },
        relations: { doctor: true },
      });
      if (!queue) throw new NotFoundException('Navbat topilmadi');
      await this.ensureDoctorAuthorization(queue, currentUser);

      const ticket = await em.findOne(QueueTicket, {
        where: { id: ticketId, queueId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!ticket) throw new NotFoundException('Navbat chiptasi topilmadi');

      if (ticket.status !== TicketStatus.SKIPPED) {
        throw new BadRequestException('Faqat SKIPPED holatidagi chipta qayta qo\'shiladi');
      }

      const activeForPatient = await em
        .createQueryBuilder(QueueTicket, 't')
        .where('t.queueId = :queueId', { queueId })
        .andWhere('t.patientId = :patientId', { patientId: ticket.patientId })
        .andWhere('t.id <> :id', { id: ticket.id })
        .andWhere('t.status IN (:...statuses)', {
          statuses: [TicketStatus.WAITING, TicketStatus.CALLED, TicketStatus.IN_PROGRESS],
        })
        .getOne();

      if (activeForPatient) {
        throw new ConflictException('Bemorda allaqachon faol navbat chiptasi mavjud');
      }

      const maxRow = await em.query(
        `SELECT COALESCE(MAX(position), 0) AS max_pos
         FROM queue_tickets
         WHERE queue_id = $1 AND position > 0`,
        [queueId],
      );
      const newPosition = Number(maxRow[0]?.max_pos || 0) + 1;

      const oldPos = ticket.position;
      ticket.position = newPosition;
      ticket.status = TicketStatus.WAITING;
      ticket.calledAt = undefined;
      const saved = await em.save(ticket);

      let appointment: Appointment | null = null;
      if (saved.appointmentId) {
        appointment = await em.findOne(Appointment, { where: { id: saved.appointmentId } });
        if (appointment) {
          appointment.status = AppointmentStatus.WAITING;
          await em.save(appointment);
        }
      }

      await em.save(
        em.create(QueueEvent, {
          queueId,
          hospitalId: queue.hospitalId,
          ticketId: saved.id,
          actorId: currentUserId,
          eventType: 'TICKET_REQUEUED',
          oldPosition: oldPos > 0 ? oldPos : undefined,
          newPosition,
          oldStatus: TicketStatus.SKIPPED,
          newStatus: TicketStatus.WAITING,
        }),
      );

      await em.save(
        em.create(AuditLog, {
          actorId: currentUserId,
          actorRole: currentUser.role,
          action: 'TICKET_REQUEUED',
          resource: 'queue_tickets',
          resourceId: saved.id,
          hospitalId: queue.hospitalId,
        }),
      );

      await this.outboxService.createEvent(
        'queue_ticket',
        saved.id,
        'QUEUE_TICKET_REQUEUED',
        {
          userId: saved.patientId,
          queueId,
          ticketId: saved.id,
          position: newPosition,
          roomNumber: queue.doctor?.roomNumber,
        },
        em,
        queue.hospitalId,
      );

      return { ticket: saved, appointment };
    });

    const snapshot = await this.snapshotService.getSnapshot(queueId, currentUser);
    this.queuesGateway.emitTicketUpdated(queueId, result.ticket.patientId, {
      queueId,
      ticketId: result.ticket.id,
      status: result.ticket.status,
      position: result.ticket.position,
    });
    if (result.appointment) {
      this.queuesGateway.emitAppointmentUpdated(result.ticket.patientId, queueId, {
        appointmentId: result.appointment.id,
        status: result.appointment.status,
        scheduledStart: result.appointment.scheduledStart,
      });
    }
    await this.queuesGateway.broadcastQueueSnapshot(queueId, snapshot.hospitalId);

    return { ticket: result.ticket, snapshot };
  }

  // ──────────────────────────────────────────────────────────
  // 6. Navbat holatini o'zgartirish (ACTIVE / PAUSED / COMPLETED)
  // ──────────────────────────────────────────────────────────

  async updateQueueStatus(
    queueId: string,
    dto: UpdateQueueStatusDto,
    currentUser: QueueActorUser,
  ): Promise<QueueSnapshot> {
    const currentUserId = this.getUserId(currentUser);

    await this.runTransaction(async (em) => {
      await em.query(`SELECT id FROM queues WHERE id = $1 FOR UPDATE`, [queueId]);
      const queue = await em.findOne(Queue, { where: { id: queueId } });
      if (!queue) throw new NotFoundException('Navbat topilmadi');
      await this.ensureDoctorAuthorization(queue, currentUser);

      const oldStatus = queue.status;
      queue.status = dto.status;
      if (dto.status === QueueStatus.PAUSED) {
        queue.pausedAt = new Date();
        queue.pausedReason = dto.pausedReason || 'Shifokor tanaffusda';
      } else {
        queue.pausedAt = undefined;
        queue.pausedReason = undefined;
      }
      await em.save(queue);

      await em.save(
        em.create(QueueEvent, {
          queueId,
          hospitalId: queue.hospitalId,
          actorId: currentUserId,
          eventType: 'QUEUE_STATUS_CHANGED',
          oldStatus,
          newStatus: dto.status,
          payload: { pausedReason: queue.pausedReason },
        }),
      );
    });

    const snapshot = await this.snapshotService.getSnapshot(queueId, currentUser);
    await this.queuesGateway.broadcastQueueSnapshot(queueId, snapshot.hospitalId);
    return snapshot;
  }

  // ──────────────────────────────────────────────────────────
  // 7. Grace period worker (CALLED bo'lib kelmaganlarni avtomatik skip)
  // ──────────────────────────────────────────────────────────

  @Interval(15000)
  async scheduledGracePeriodCheck() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    await this.processGracePeriodExpirations();
  }

  async processGracePeriodExpirations(now = new Date()): Promise<{
    checked: number;
    skipped: number;
  }> {
    if (this.dbContext && !this.dbContext.getStore()?.entityManager) {
      const hospitals = await this.dbContext.query<{ id: string }[]>(
        `SELECT id FROM get_active_hospital_ids_for_worker()`,
      );
      let checked = 0;
      let skipped = 0;
      for (const h of hospitals) {
        const res = await this.dbContext.runWithContext(
          { role: 'HOSPITAL_WORKER', hospitalId: h.id },
          () => this.processGracePeriodInCurrentContext(now),
        );
        checked += res.checked;
        skipped += res.skipped;
      }
      return { checked, skipped };
    }

    return this.processGracePeriodInCurrentContext(now);
  }

  private async processGracePeriodInCurrentContext(now = new Date()): Promise<{
    checked: number;
    skipped: number;
  }> {
    const graceSeconds = Number(
      this.configService.get<number>('GRACE_PERIOD_SECONDS', 300),
    );
    const cutoff = new Date(now.getTime() - graceSeconds * 1000);

    const expiredCalledTickets = await this.ticketRepo
      .createQueryBuilder('t')
      .where('t.status = :status', { status: TicketStatus.CALLED })
      .andWhere('t.calledAt IS NOT NULL')
      .andWhere('t.calledAt <= :cutoff', { cutoff })
      .andWhere('(t.checkedInAt IS NULL OR t.checkedInAt < t.calledAt)')
      .getMany();

    let skippedCount = 0;
    for (const ticket of expiredCalledTickets) {
      try {
        const res = await this.skipTicket(
          ticket.queueId,
          ticket.id,
          { reason: 'Grace period muddati tugadi' },
          null,
          true,
        );
        if (!res.abortedBecauseCheckedIn && !res.idempotent) {
          skippedCount++;
        }
      } catch (err: any) {
        this.logger.warn(
          `Grace period skip xatosi (ticket=${ticket.id}): ${err?.message}`,
        );
      }
    }

    return { checked: expiredCalledTickets.length, skipped: skippedCount };
  }

  // ──────────────────────────────────────────────────────────
  // Qabulxona (REGISTRAR / HOSPITAL_ADMIN): Kelgan bemorni ro'yxatga olish,
  // to'lovni qabul qilish va qog'oz navbat chekini (talonini) chiqarish
  // ──────────────────────────────────────────────────────────

  async registerReceptionWalkIn(
    dto: ReceptionWalkInDto,
    currentUser: QueueActorUser,
  ) {
    const phone = normalizeUzPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException('Telefon raqami +998XXXXXXXXX formatida bo\'lishi kerak');
    }

    const currentUserId = this.getUserId(currentUser);
    const queue = await this.getOrCreateDoctorQueue(dto.doctorId);

    const txResult = await this.runTransaction(async (em) => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [queue.id]);

      const lockedQueue = await em.findOne(Queue, {
        where: { id: queue.id },
        relations: { doctor: { user: true, specialty: true, hospital: true } },
      });
      if (!lockedQueue || !lockedQueue.doctor) {
        throw new NotFoundException('Shifokor navbati topilmadi');
      }

      if (
        currentUser.role !== UserRole.SUPER_ADMIN &&
        currentUser.hospitalId &&
        currentUser.hospitalId !== lockedQueue.hospitalId
      ) {
        throw new ForbiddenException('Boshqa klinika navbatiga bemor qo\'shish taqiqlanadi');
      }

      if (lockedQueue.status === QueueStatus.COMPLETED) {
        throw new BadRequestException('Ushbu shifokorning bugungi navbati yakunlangan');
      }

      let selectedService: Service | null = null;
      if (dto.serviceId) {
        selectedService = await em.findOne(Service, {
          where: { id: dto.serviceId, isActive: true },
        });
        if (!selectedService || selectedService.hospitalId !== lockedQueue.hospitalId) {
          throw new NotFoundException('Tanlangan xizmat ushbu klinikada topilmadi');
        }
      }

      // Bemorni topish yoki yangi PATIENT yaratish
      const firstName = dto.firstName.trim();
      const lastName = dto.lastName.trim();
      let patientId = '';
      let patientFullName = `${firstName} ${lastName}`;

      if (this.dbContext) {
        const pRows = await em.query<
          { id: string; phone: string; full_name: string }[]
        >(`SELECT * FROM reception_find_or_create_patient($1, $2, $3)`, [
          phone,
          firstName,
          lastName,
        ]);
        if (!pRows.length) {
          throw new BadRequestException('Bemorni ro\'yxatga olishda xatolik');
        }
        patientId = pRows[0].id;
        patientFullName = pRows[0].full_name;
      } else {
        let p = await em.findOne(User, { where: { phone } });
        if (!p) {
          p = await em.save(
            em.create(User, {
              phone,
              firstName,
              lastName,
              fullName: patientFullName,
              role: UserRole.PATIENT,
              mustChangePassword: true,
            }),
          );
        }
        patientId = p.id;
        patientFullName = p.fullName;
      }

      const existingActive = await em
        .createQueryBuilder(QueueTicket, 't')
        .where('t.queueId = :queueId', { queueId: lockedQueue.id })
        .andWhere('t.patientId = :patientId', { patientId })
        .andWhere('t.status IN (:...statuses)', {
          statuses: [TicketStatus.WAITING, TicketStatus.CALLED, TicketStatus.IN_PROGRESS],
        })
        .getOne();

      if (existingActive) {
        throw new ConflictException(
          `Ushbu bemor allaqachon bu shifokor navbatida (#${existingActive.position}-raqam)`,
        );
      }

      const finalAmount =
        dto.paymentMethod === PaymentMethod.FREE
          ? 0
          : dto.paymentAmount !== undefined
            ? Number(dto.paymentAmount)
            : Number(selectedService?.price ?? 0);
      const finalPaymentStatus =
        dto.paymentMethod === PaymentMethod.FREE ? PaymentStatus.FREE : PaymentStatus.PAID;

      const appointment = await em.save(
        em.create(Appointment, {
          hospitalId: lockedQueue.hospitalId,
          patientId,
          doctorId: lockedQueue.doctorId,
          serviceId: selectedService?.id,
          type: AppointmentType.WALK_IN_QUEUE,
          status: AppointmentStatus.WAITING,
          notes: dto.notes?.trim() || undefined,
          createdBy: currentUserId,
          paymentAmount: finalAmount,
          paymentMethod: dto.paymentMethod,
          paymentStatus: finalPaymentStatus,
          paidAt: new Date(),
        }),
      );

      const maxRow = await em.query(
        `SELECT get_queue_next_position($1) AS next_pos`,
        [lockedQueue.id],
      );
      const nextPosition = Number(maxRow[0]?.next_pos || 1);

      const waitingAheadCount = await em
        .createQueryBuilder(QueueTicket, 't')
        .where('t.queueId = :queueId', { queueId: lockedQueue.id })
        .andWhere('t.status IN (:...statuses)', {
          statuses: [TicketStatus.WAITING, TicketStatus.CALLED, TicketStatus.IN_PROGRESS],
        })
        .getCount();

      const ticket = await em.save(
        em.create(QueueTicket, {
          queueId: lockedQueue.id,
          hospitalId: lockedQueue.hospitalId,
          appointmentId: appointment.id,
          patientId,
          position: nextPosition,
          status: TicketStatus.WAITING,
          checkedInAt: new Date(),
        }),
      );

      await em.save(
        em.create(QueueEvent, {
          queueId: lockedQueue.id,
          hospitalId: lockedQueue.hospitalId,
          ticketId: ticket.id,
          actorId: currentUserId,
          eventType: 'RECEPTION_WALK_IN_TICKET',
          newPosition: nextPosition,
          newStatus: TicketStatus.WAITING,
          payload: {
            appointmentId: appointment.id,
            paymentMethod: dto.paymentMethod,
            paymentAmount: finalAmount,
          },
        }),
      );

      await em.save(
        em.create(AuditLog, {
          actorId: currentUserId,
          actorRole: currentUser.role,
          action: 'RECEPTION_ISSUE_TICKET',
          resource: 'queue_tickets',
          resourceId: ticket.id,
          hospitalId: lockedQueue.hospitalId,
          details: {
            position: nextPosition,
            doctorId: lockedQueue.doctorId,
            paymentMethod: dto.paymentMethod,
            paymentAmount: finalAmount,
          },
        }),
      );

      const hospital =
        lockedQueue.doctor.hospital ||
        (await em.findOne(Hospital, { where: { id: lockedQueue.hospitalId } }));

      return {
        ticket,
        appointment,
        hospital,
        doctor: lockedQueue.doctor,
        service: selectedService,
        patientFullName,
        patientPhone: phone,
        waitingAheadCount,
        finalAmount,
        finalPaymentStatus,
      };
    });

    const snapshot = await this.snapshotService.getSnapshot(queue.id, currentUser);
    await this.queuesGateway.broadcastQueueSnapshot(queue.id, snapshot.hospitalId);

    const slotMin = snapshot.slotDurationMinutes || 20;
    const roomPrefix = txResult.doctor.roomNumber
      ? txResult.doctor.roomNumber.replace(/\s+/g, '')
      : 'A';
    const ticketLabel = `${roomPrefix}-${String(txResult.ticket.position).padStart(2, '0')}`;

    return {
      receipt: {
        ticketId: txResult.ticket.id,
        appointmentId: txResult.appointment.id,
        queueId: queue.id,
        position: txResult.ticket.position,
        ticketLabel,
        patientsAhead: txResult.waitingAheadCount,
        estimatedWaitMinutes: txResult.waitingAheadCount * slotMin,
        hospitalName: txResult.hospital?.name || 'SmartFlow Klinikasi',
        hospitalAddress: txResult.hospital?.address || '',
        hospitalPhone: txResult.hospital?.phone || '',
        patientFullName: txResult.patientFullName,
        patientPhone: txResult.patientPhone,
        doctorFullName: txResult.doctor.user?.fullName || 'Shifokor',
        roomNumber: txResult.doctor.roomNumber || '—',
        specialtyNameUz: txResult.doctor.specialty?.nameUz || '—',
        specialtyNameRu: txResult.doctor.specialty?.nameRu || '—',
        serviceNameUz: txResult.service?.nameUz || txResult.doctor.specialty?.nameUz || 'Shifokor ko\'rigi',
        serviceNameRu: txResult.service?.nameRu || txResult.doctor.specialty?.nameRu || 'Консультация врача',
        paymentAmount: txResult.finalAmount,
        paymentMethod: dto.paymentMethod,
        paymentStatus: txResult.finalPaymentStatus,
        issuedAt: txResult.ticket.createdAt,
      },
      snapshot,
    };
  }

  async getTodayReceptionTickets(currentUser: QueueActorUser, date?: string) {
    const targetDate = date || getTashkentDateString();
    const qb = this.ticketRepo
      .createQueryBuilder('t')
      .innerJoinAndSelect('t.queue', 'q')
      .leftJoinAndSelect('q.doctor', 'd')
      .leftJoinAndSelect('d.user', 'du')
      .leftJoinAndSelect('d.specialty', 'ds')
      .leftJoinAndSelect('d.hospital', 'h')
      .leftJoinAndSelect('t.patient', 'p')
      .leftJoinAndSelect('t.appointment', 'a')
      .leftJoinAndSelect('a.service', 'srv')
      .where('q.serviceDate = :targetDate', { targetDate });

    if (currentUser.role !== UserRole.SUPER_ADMIN && currentUser.hospitalId) {
      qb.andWhere('t.hospitalId = :hospitalId', { hospitalId: currentUser.hospitalId });
    }

    const tickets = await qb.orderBy('t.createdAt', 'DESC').take(100).getMany();

    return tickets.map((t) => {
      const roomPrefix = t.queue?.doctor?.roomNumber
        ? t.queue.doctor.roomNumber.replace(/\s+/g, '')
        : 'A';
      return {
        ticketId: t.id,
        appointmentId: t.appointmentId || '',
        queueId: t.queueId,
        position: t.position,
        ticketLabel: `${roomPrefix}-${String(t.position).padStart(2, '0')}`,
        status: t.status,
        patientsAhead: 0,
        estimatedWaitMinutes: 0,
        hospitalName: t.queue?.doctor?.hospital?.name || 'SmartFlow Klinikasi',
        hospitalAddress: t.queue?.doctor?.hospital?.address || '',
        hospitalPhone: t.queue?.doctor?.hospital?.phone || '',
        patientFullName: t.patient?.fullName || 'Bemor',
        patientPhone: t.patient?.phone || '',
        doctorFullName: t.queue?.doctor?.user?.fullName || 'Shifokor',
        roomNumber: t.queue?.doctor?.roomNumber || '—',
        specialtyNameUz: t.queue?.doctor?.specialty?.nameUz || '—',
        specialtyNameRu: t.queue?.doctor?.specialty?.nameRu || '—',
        serviceNameUz:
          t.appointment?.service?.nameUz ||
          t.queue?.doctor?.specialty?.nameUz ||
          'Shifokor ko\'rigi',
        serviceNameRu:
          t.appointment?.service?.nameRu ||
          t.queue?.doctor?.specialty?.nameRu ||
          'Консультация врача',
        paymentAmount: Number(t.appointment?.paymentAmount ?? 0),
        paymentMethod: t.appointment?.paymentMethod || 'FREE',
        paymentStatus: t.appointment?.paymentStatus || 'UNPAID',
        issuedAt: t.createdAt,
      };
    });
  }
}
