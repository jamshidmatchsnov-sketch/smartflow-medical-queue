import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Queue } from './queue.entity';
import { QueueTicket } from './queue-ticket.entity';
import { Doctor } from '../doctors/doctor.entity';
import { DoctorScheduleTemplate } from '../doctors/doctor-schedule-template.entity';
import { DayOfWeek, QueueStatus, TicketStatus, UserRole } from '../../common/enums';
import { DbContextService } from '../../database/db-context.service';

export interface SnapshotViewer {
  id?: string;
  sub?: string;
  role: UserRole | string;
}

export interface SafeTicketView {
  id: string;
  queueId: string;
  appointmentId?: string | null;
  patientId?: string;
  position: number;
  status: TicketStatus;
  calledAt?: Date | null;
  checkedInAt?: Date | null;
  completedAt?: Date | null;
  skipCount: number;
  createdAt: Date;
  patient?: {
    id: string;
    fullName: string;
    phone: string;
  };
}

export interface QueueSnapshot {
  queueId: string;
  hospitalId: string;
  doctorId: string;
  serviceDate: string;
  status: QueueStatus;
  pausedAt?: Date | null;
  pausedReason?: string | null;
  slotDurationMinutes: number;
  doctor?: {
    id: string;
    userId: string;
    roomNumber?: string | null;
    fullName: string;
    specialtyNameUz?: string;
    specialtyNameRu?: string;
  };
  currentTicket: SafeTicketView | null;
  waitingPositions: number[];
  waitingCount: number;
  completedCount: number;
  myTicket?: (SafeTicketView & { patientsAhead: number; estimatedWaitMinutes: number }) | null;
  tickets?: SafeTicketView[];
  serverTimestamp: string;
}

const DATE_TO_DAYOFWEEK: Record<number, DayOfWeek> = {
  0: DayOfWeek.SUNDAY,
  1: DayOfWeek.MONDAY,
  2: DayOfWeek.TUESDAY,
  3: DayOfWeek.WEDNESDAY,
  4: DayOfWeek.THURSDAY,
  5: DayOfWeek.FRIDAY,
  6: DayOfWeek.SATURDAY,
};

export function getTashkentDateString(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

@Injectable()
export class QueueSnapshotService {
  constructor(
    @InjectRepository(Queue)
    private readonly queueRepoFallback: Repository<Queue>,
    @InjectRepository(QueueTicket)
    private readonly ticketRepoFallback: Repository<QueueTicket>,
    @InjectRepository(Doctor)
    private readonly doctorRepoFallback: Repository<Doctor>,
    @InjectRepository(DoctorScheduleTemplate)
    private readonly templateRepoFallback: Repository<DoctorScheduleTemplate>,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private get queueRepo(): Repository<Queue> {
    return this.dbContext ? this.dbContext.getRepository(Queue, this.queueRepoFallback) : this.queueRepoFallback;
  }

  private get ticketRepo(): Repository<QueueTicket> {
    return this.dbContext ? this.dbContext.getRepository(QueueTicket, this.ticketRepoFallback) : this.ticketRepoFallback;
  }

  private get templateRepo(): Repository<DoctorScheduleTemplate> {
    return this.dbContext
      ? this.dbContext.getRepository(DoctorScheduleTemplate, this.templateRepoFallback)
      : this.templateRepoFallback;
  }

  async getDoctorSlotDuration(doctorId: string, serviceDate: string, em?: EntityManager): Promise<number> {
    const templateRepo = em ? em.getRepository(DoctorScheduleTemplate) : this.templateRepo;
    const [year, month, day] = serviceDate.split('-').map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    const dayEnum = DATE_TO_DAYOFWEEK[utcDate.getUTCDay()];
    const tpl = await templateRepo.findOne({
      where: { doctorId, dayOfWeek: dayEnum, isActive: true },
    });
    return tpl?.slotDurationMinutes ?? 20;
  }

  async getSnapshot(
    queueId: string,
    viewer?: SnapshotViewer,
    em?: EntityManager,
  ): Promise<QueueSnapshot> {
    const queueRepo = em ? em.getRepository(Queue) : this.queueRepo;
    const ticketRepo = em ? em.getRepository(QueueTicket) : this.ticketRepo;

    const queue = await queueRepo.findOne({
      where: { id: queueId },
      relations: { doctor: { user: true, specialty: true } },
    });

    if (!queue) {
      throw new NotFoundException('Navbat topilmadi');
    }

    const tickets = await ticketRepo.find({
      where: { queueId },
      relations: { patient: true },
      order: { position: 'ASC', createdAt: 'ASC' },
    });

    const slotDurationMinutes = await this.getDoctorSlotDuration(
      queue.doctorId,
      queue.serviceDate,
      em,
    );

    const isStaff =
      viewer !== undefined &&
      [
        UserRole.DOCTOR,
        UserRole.REGISTRAR,
        UserRole.DIRECTOR,
        UserRole.HOSPITAL_ADMIN,
        UserRole.SUPER_ADMIN,
        'HOSPITAL_WORKER',
      ].includes(viewer.role);
    const viewerId = viewer?.id || viewer?.sub;

    const sanitizeTicket = (t: QueueTicket, includeOwner = false): SafeTicketView => ({
      id: t.id,
      queueId: t.queueId,
      appointmentId: t.appointmentId ?? null,
      patientId: isStaff || includeOwner ? t.patientId : undefined,
      position: t.position,
      status: t.status,
      calledAt: t.calledAt ?? null,
      checkedInAt: t.checkedInAt ?? null,
      completedAt: t.completedAt ?? null,
      skipCount: t.skipCount,
      createdAt: t.createdAt,
      patient:
        isStaff && t.patient
          ? {
              id: t.patient.id,
              fullName: t.patient.fullName,
              phone: t.patient.phone,
            }
          : undefined,
    });

    let currentTicket: SafeTicketView | null = null;
    let waitingPositions: number[] = [];
    let completedCount = 0;

    if (!isStaff && this.dbContext) {
      // RLS ostida bemor boshqa bemorlarning qatorlarini ko'rmaydi; umumiy PII siz statistika RPC dan olinadi
      const statsRows = await this.dbContext.query<any[]>(
        `SELECT * FROM get_queue_public_stats($1)`,
        [queueId],
      );
      const st = statsRows[0];
      if (st) {
        waitingPositions = (st.waiting_positions || []).map(Number);
        completedCount = Number(st.completed_count || 0);
        if (st.current_ticket_id) {
          currentTicket = {
            id: st.current_ticket_id,
            queueId,
            appointmentId: null,
            position: Number(st.current_position),
            status: st.current_status as TicketStatus,
            calledAt: st.current_called_at ?? null,
            checkedInAt: st.current_checked_in_at ?? null,
            completedAt: null,
            skipCount: 0,
            createdAt: queue.createdAt,
          };
        }
      }
    } else {
      const inProgress = tickets.find((t) => t.status === TicketStatus.IN_PROGRESS);
      const called = tickets.find((t) => t.status === TicketStatus.CALLED);
      const currentRaw = inProgress || called || null;
      currentTicket = currentRaw ? sanitizeTicket(currentRaw) : null;

      const waitingTickets = tickets
        .filter((t) => t.status === TicketStatus.WAITING && t.position > 0)
        .sort((a, b) => a.position - b.position);
      waitingPositions = waitingTickets.map((t) => t.position);
      completedCount = tickets.filter((t) => t.status === TicketStatus.COMPLETED).length;
    }

    let myTicket: QueueSnapshot['myTicket'] = null;
    if (viewerId) {
      const ownActive = tickets.find(
        (t) =>
          t.patientId === viewerId &&
          [TicketStatus.WAITING, TicketStatus.CALLED, TicketStatus.IN_PROGRESS].includes(t.status),
      );
      const ownLatest = ownActive || [...tickets].reverse().find((t) => t.patientId === viewerId);

      if (ownLatest) {
        let patientsAhead = 0;
        if (ownLatest.status === TicketStatus.WAITING) {
          patientsAhead = waitingPositions.filter((pos) => pos < ownLatest.position).length;
          if (currentTicket) {
            patientsAhead += 1;
          }
        }
        myTicket = {
          ...sanitizeTicket(ownLatest, true),
          patientsAhead,
          estimatedWaitMinutes: patientsAhead * slotDurationMinutes,
        };
      }
    }

    return {
      queueId: queue.id,
      hospitalId: queue.hospitalId,
      doctorId: queue.doctorId,
      serviceDate: queue.serviceDate,
      status: queue.status,
      pausedAt: queue.pausedAt ?? null,
      pausedReason: queue.pausedReason ?? null,
      slotDurationMinutes,
      doctor: queue.doctor
        ? {
            id: queue.doctor.id,
            userId: queue.doctor.userId,
            roomNumber: queue.doctor.roomNumber ?? null,
            fullName: queue.doctor.user?.fullName || '',
            specialtyNameUz: queue.doctor.specialty?.nameUz,
            specialtyNameRu: queue.doctor.specialty?.nameRu,
          }
        : undefined,
      currentTicket,
      waitingPositions,
      waitingCount: waitingPositions.length,
      completedCount,
      myTicket,
      tickets: isStaff ? tickets.map((t) => sanitizeTicket(t)) : undefined,
      serverTimestamp: new Date().toISOString(),
    };
  }
}
