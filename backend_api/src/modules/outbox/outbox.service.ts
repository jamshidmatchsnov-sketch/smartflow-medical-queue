import { Injectable, Logger, Optional, Inject, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThanOrEqual, EntityManager } from 'typeorm';
import { Interval } from '@nestjs/schedule';
import { OutboxEvent } from './outbox-event.entity';
import { OutboxStatus } from '../../common/enums';
import { NotificationsService } from '../notifications/notifications.service';
import { QueuesGateway } from '../queues/queues.gateway';
import { DbContextService } from '../../database/db-context.service';

export interface OutboxDispatchHook {
  dispatch(event: OutboxEvent): Promise<void>;
}

@Injectable()
export class OutboxService {
  private readonly logger = new Logger(OutboxService.name);

  constructor(
    @InjectRepository(OutboxEvent)
    private readonly outboxRepoFallback: Repository<OutboxEvent>,
    private readonly notificationsService: NotificationsService,
    @Optional()
    @Inject(forwardRef(() => QueuesGateway))
    private readonly queuesGateway?: QueuesGateway,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private get outboxRepository(): Repository<OutboxEvent> {
    return this.dbContext
      ? this.dbContext.getRepository(OutboxEvent, this.outboxRepoFallback)
      : this.outboxRepoFallback;
  }

  async createEvent(
    aggregate: string,
    aggregateId: string,
    eventType: string,
    payload: Record<string, unknown>,
    em?: EntityManager,
    hospitalId?: string,
  ): Promise<OutboxEvent> {
    const repo = em ? em.getRepository(OutboxEvent) : this.outboxRepository;
    const resolvedHospitalId =
      hospitalId || (typeof payload?.hospitalId === 'string' ? payload.hospitalId : undefined);
    const event = repo.create({
      aggregate,
      aggregateId,
      hospitalId: resolvedHospitalId,
      eventType,
      payload,
      status: OutboxStatus.PENDING,
    });
    return repo.save(event);
  }

  /**
   * Har 5 soniyada outbox_events jadvalidagi navbatdagi vazifalarni tekshirish (MVP poller)
   */
  @Interval(5000)
  async scheduledPoll() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    await this.processOutboxEvents();
  }

  async processOutboxEvents(customDispatcher?: (event: OutboxEvent) => Promise<void>): Promise<{
    processed: number;
    succeeded: number;
    failed: number;
  }> {
    // Agar allaqachon HTTP/ALS kontekstida bo'lmasa, har bir aktiv klinika uchun alohida kontekstda aylanish
    if (this.dbContext && !this.dbContext.getStore()?.entityManager) {
      const hospitals = await this.dbContext.query<{ id: string }[]>(
        `SELECT id FROM get_active_hospital_ids_for_worker()`,
      );
      const totals = { processed: 0, succeeded: 0, failed: 0 };

      for (const h of hospitals) {
        const res = await this.dbContext.runWithContext(
          { role: 'HOSPITAL_WORKER', hospitalId: h.id },
          () => this.processBatchInCurrentContext(customDispatcher),
        );
        totals.processed += res.processed;
        totals.succeeded += res.succeeded;
        totals.failed += res.failed;
      }

      // Global (hospital_id IS NULL) hodisalar uchun
      const globalRes = await this.dbContext.runWithContext(
        { role: 'HOSPITAL_WORKER', hospitalId: '' },
        () => this.processBatchInCurrentContext(customDispatcher),
      );
      totals.processed += globalRes.processed;
      totals.succeeded += globalRes.succeeded;
      totals.failed += globalRes.failed;

      return totals;
    }

    return this.processBatchInCurrentContext(customDispatcher);
  }

  private async processBatchInCurrentContext(
    customDispatcher?: (event: OutboxEvent) => Promise<void>,
  ): Promise<{
    processed: number;
    succeeded: number;
    failed: number;
  }> {
    const repo = this.outboxRepository;
    const pendingEvents = await repo.find({
      where: {
        status: OutboxStatus.PENDING,
        processAfter: LessThanOrEqual(new Date()),
      },
      take: 20,
      order: { createdAt: 'ASC' },
    });

    if (pendingEvents.length === 0) {
      return { processed: 0, succeeded: 0, failed: 0 };
    }

    let succeeded = 0;
    let failed = 0;

    for (const event of pendingEvents) {
      try {
        event.status = OutboxStatus.PROCESSING;
        event.attempts += 1;
        await repo.save(event);

        if (customDispatcher) {
          await customDispatcher(event);
        } else {
          await this.dispatchDefault(event);
        }

        event.status = OutboxStatus.DONE;
        event.processedAt = new Date();
        event.lastError = undefined;
        await repo.save(event);
        succeeded++;
      } catch (error: any) {
        event.status = event.attempts >= 5 ? OutboxStatus.FAILED : OutboxStatus.PENDING;
        event.lastError = error?.message || 'Noma\'lum xatolik';
        event.processAfter = new Date(Date.now() + Math.pow(2, event.attempts) * 1000);
        await repo.save(event);
        failed++;
        this.logger.error(`[OUTBOX ERROR] ${event.id} (attempt ${event.attempts}): ${event.lastError}`);
      }
    }

    return { processed: pendingEvents.length, succeeded, failed };
  }

  private async dispatchDefault(event: OutboxEvent): Promise<void> {
    const p = event.payload as Record<string, any>;
    const userId = p?.userId as string | undefined;

    if (userId) {
      const msg = this.buildNotificationMessage(event.eventType, p);
      const savedNotification = await this.notificationsService.createNotification({
        userId,
        hospitalId: event.hospitalId,
        type: event.eventType,
        ...msg,
      });

      this.logger.log(`[SMS MOCK / OUTBOX] event=${event.eventType} — ${msg.bodyUz}`);

      this.queuesGateway?.emitNotificationCreated(userId, {
        id: savedNotification.id,
        type: savedNotification.type,
        titleUz: savedNotification.titleUz,
        titleRu: savedNotification.titleRu,
        bodyUz: savedNotification.bodyUz,
        bodyRu: savedNotification.bodyRu,
        createdAt: savedNotification.createdAt,
      });
    } else {
      this.logger.debug(`[OUTBOX] Qayta ishlandi: ${event.eventType} (${event.aggregateId})`);
    }
  }

  private buildNotificationMessage(eventType: string, payload: Record<string, any>) {
    const pos = payload?.position ?? '';
    const room = payload?.roomNumber ? ` (${payload.roomNumber}-xona)` : '';
    const roomRu = payload?.roomNumber ? ` (каб. ${payload.roomNumber})` : '';

    switch (eventType) {
      case 'QUEUE_PATIENT_CALLED':
        return {
          titleUz: 'Navbatingiz keldi!',
          titleRu: 'Ваша очередь подошла!',
          bodyUz: `Siz #${pos} raqam bilan chaqirildingiz${room}. Iltimos, qabul xonasiga kiring.`,
          bodyRu: `Ваш номер #${pos} вызван${roomRu}. Пожалуйста, пройдите в кабинет.`,
        };
      case 'QUEUE_TICKET_REQUEUED':
      case 'QUEUE_TICKET_SKIPPED_REQUEUED':
        return {
          titleUz: 'Navbat o\'rningiz yangilandi',
          titleRu: 'Ваша позиция в очереди обновлена',
          bodyUz: `Chaqiruv o'tkazib yuborilgani sababli yangi navbat raqamingiz: #${pos}.`,
          bodyRu: `Из-за пропуска вызова ваш новый номер в очереди: #${pos}.`,
        };
      case 'QUEUE_TICKET_SKIPPED':
        return {
          titleUz: 'Navbat o\'tkazib yuborildi',
          titleRu: 'Очередь пропущена',
          bodyUz: 'Chaqiruvga kelmaganingiz uchun navbat o\'tkazib yuborildi. Registraturaga murojaat qiling.',
          bodyRu: 'Вы не явились на вызов. Обратитесь в регистратуру для повторной записи.',
        };
      case 'QUEUE_JOINED':
        return {
          titleUz: 'Jonli navbatga qo\'shildingiz',
          titleRu: 'Вы в живой очереди',
          bodyUz: `Navbatdagi raqamingiz: #${pos}${room}.`,
          bodyRu: `Ваш номер в очереди: #${pos}${roomRu}.`,
        };
      default:
        return {
          titleUz: 'SmartFlow bildirishnoma',
          titleRu: 'Уведомление SmartFlow',
          bodyUz: 'Qabul yoki navbat holati yangilandi.',
          bodyRu: 'Статус записи или очереди обновлен.',
        };
    }
  }
}
