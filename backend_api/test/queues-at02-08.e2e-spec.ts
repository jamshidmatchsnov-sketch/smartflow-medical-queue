import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { io as ioClient, Socket } from 'socket.io-client';
import { createTestApp, cleanQueues, queryAsSuperAdmin, TestContext } from './helpers/test-setup';
import { QueuesService } from '../src/modules/queues/queues.service';
import { OutboxService } from '../src/modules/outbox/outbox.service';
import { TicketStatus, OutboxStatus } from '../src/common/enums';

describe('Bosqich 4: Jonli Navbat, Skip/Requeue, Grace Period, Outbox & Socket.IO (AT-02..AT-08)', () => {
  let ctx: TestContext;
  let queuesService: QueuesService;
  let outboxService: OutboxService;

  const patientUuid = (n: number) =>
    `f0000000-0000-4000-8000-0000000000${n.toString().padStart(2, '0')}`;

  beforeAll(async () => {
    ctx = await createTestApp();
    queuesService = ctx.app.get(QueuesService);
    outboxService = ctx.app.get(OutboxService);
  });

  afterAll(async () => {
    if (ctx?.app) {
      await ctx.app.close();
    }
  });

  beforeEach(async () => {
    await cleanQueues(ctx.dataSource);
  });

  it('AT-02 & AT-08: 11-navbat skip qilinganda 12–18 -> 11–17 ga suriladi va 11* -> 18 ga ko\'chadi (constraint xatosiz)', async () => {
    // 1. Shifokor 1 uchun bugungi navbatni olish
    const queueRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/queues/doctor/${ctx.doctor1Id}`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .expect(200);

    const queueId = queueRes.body.queueId;

    // 2. 18 ta bemorni navbatga qo'shish (1..18)
    const tickets: Array<{ id: string; patientId: string; position: number }> = [];
    for (let i = 1; i <= 18; i++) {
      const checkInRes = await request(ctx.app.getHttpServer())
        .post(`/api/v1/queues/${queueId}/check-in`)
        .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
        .send({ patientId: patientUuid(i) })
        .expect(201);
      tickets.push(checkInRes.body.ticket);
    }

    // 3. 1..10 bemorlarni chaqirib, boshlab va yakunlab chiqish
    for (let i = 0; i < 10; i++) {
      const callRes = await request(ctx.app.getHttpServer())
        .post(`/api/v1/queues/${queueId}/call-next`)
        .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
        .expect(201);
      const tId = callRes.body.ticket.id;

      await request(ctx.app.getHttpServer())
        .post(`/api/v1/queues/${queueId}/tickets/${tId}/start`)
        .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
        .expect(201);

      await request(ctx.app.getHttpServer())
        .post(`/api/v1/queues/${queueId}/tickets/${tId}/complete`)
        .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
        .expect(201);
    }

    // 4. 11-chi bemorni chaqirish (CALLED)
    const call11Res = await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/call-next`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(201);
    const ticket11 = call11Res.body.ticket;
    expect(ticket11.position).toBe(11);
    expect(ticket11.status).toBe(TicketStatus.CALLED);

    // 5. 11-chi bemor kelmadi -> SKIP (autoRequeue = true)
    const skipIdempotencyKey = '11111111-1111-4111-8111-111111111111';
    const skipRes = await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/tickets/${ticket11.id}/skip`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .send({ reason: 'Kelmadi', idempotencyKey: skipIdempotencyKey })
      .expect(201);

    expect(skipRes.body.idempotent).toBe(false);
    expect(skipRes.body.ticket.position).toBe(18);
    expect(skipRes.body.ticket.status).toBe(TicketStatus.WAITING);
    expect(skipRes.body.ticket.skipCount).toBe(1);

    // 6. Bazadagi barcha 12..18 ticketlar endi 11..17 ekanligini va 11* -> 18 da ekanligini tekshirish
    const dbTickets = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT patient_id, position, status, skip_count
       FROM queue_tickets
       WHERE queue_id = $1 AND status = 'WAITING'
       ORDER BY position ASC`,
      [queueId],
    );
    expect(dbTickets).toHaveLength(8);
    expect(dbTickets.map((r: any) => Number(r.position))).toEqual([11, 12, 13, 14, 15, 16, 17, 18]);
    // 11-bemor endi 18-o'rinda, 12-bemor 11-o'rinda
    expect(dbTickets[0].patient_id).toBe(patientUuid(12));
    expect(dbTickets[6].patient_id).toBe(patientUuid(18));
    expect(dbTickets[7].patient_id).toBe(patientUuid(11));
    expect(Number(dbTickets[7].skip_count)).toBe(1);

    // AT-03: Takroriy skip event (bir xil idempotencyKey) navbatni qayta o'zgartirmasligi kerak
    const duplicateSkipRes = await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/tickets/${ticket11.id}/skip`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .send({ reason: 'Takroriy skip', idempotencyKey: skipIdempotencyKey })
      .expect(201);

    expect(duplicateSkipRes.body.idempotent).toBe(true);

    const dbTicketsAfterDup = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT patient_id, position FROM queue_tickets WHERE queue_id = $1 AND status = 'WAITING' ORDER BY position ASC`,
      [queueId],
    );
    expect(dbTicketsAfterDup[0].patient_id).toBe(patientUuid(12));
    expect(dbTicketsAfterDup[7].patient_id).toBe(patientUuid(11));
  });

  it('AT-04: CALLED bemor grace period ichida check-in qilsa worker uni SKIPPED qilmaydi; aks holda skip qiladi', async () => {
    const queueRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/queues/doctor/${ctx.doctor1Id}`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .expect(200);
    const queueId = queueRes.body.queueId;

    // 2 ta bemor qo'shamiz
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/check-in`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .send({ patientId: ctx.patient1Id })
      .expect(201);

    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/check-in`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .send({ patientId: ctx.patient2Id })
      .expect(201);

    // 1-bemorni chaqiramiz (CALLED)
    const callRes = await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/call-next`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(201);
    const ticket1Id = callRes.body.ticket.id;

    // called_at ni 10 daqiqa oldinga suramiz (grace period = 300s dan oshgan deb simulatsiya),
    // LEKIN bemor check-in qiladi!
    const pastCalledAt = new Date(Date.now() - 10 * 60 * 1000);
    await queryAsSuperAdmin(
      ctx.dataSource,
      `UPDATE queue_tickets SET called_at = $1, checked_in_at = $2 WHERE id = $3`,
      [pastCalledAt, new Date(pastCalledAt.getTime() - 60 * 1000), ticket1Id],
    );

    // Patient 1 check-in qiladi (checkedInAt >= calledAt)
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/check-in`)
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({ ticketId: ticket1Id })
      .expect(201);

    // Grace period worker ishlaydi — check-in qilgani uchun skip QILMASLIGI kerak!
    const workerRes1 = await queuesService.processGracePeriodExpirations(new Date());
    expect(workerRes1.skipped).toBe(0);

    const checkTicket1 = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT status FROM queue_tickets WHERE id = $1`,
      [ticket1Id],
    );
    expect(checkTicket1[0].status).toBe(TicketStatus.CALLED);

    // Endi check-in qilmagan CALLED holatni test qilamiz: ticket1 yakunlanib, ticket2 chaqiriladi va check-in qilmaydi
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/tickets/${ticket1Id}/start`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(201);
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/tickets/${ticket1Id}/complete`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(201);

    const call2Res = await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/call-next`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(201);
    const ticket2Id = call2Res.body.ticket.id;

    // ticket2 called_at ni grace period'dan oldinga suramiz, check-in yo'q!
    await queryAsSuperAdmin(
      ctx.dataSource,
      `UPDATE queue_tickets SET called_at = $1, checked_in_at = NULL WHERE id = $2`,
      [new Date(Date.now() - 10 * 60 * 1000), ticket2Id],
    );

    const workerRes2 = await queuesService.processGracePeriodExpirations(new Date());
    expect(workerRes2.skipped).toBe(1);
  });

  it('AT-07: Outbox retry mexanizmi (vaqtincha xato bo\'lsa navbat saqlanadi va keyin qayta urinib DONE bo\'ladi)', async () => {
    const queueRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/queues/doctor/${ctx.doctor1Id}`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .expect(200);
    const queueId = queueRes.body.queueId;

    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/check-in`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .send({ patientId: ctx.patient1Id })
      .expect(201);

    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/call-next`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
      .expect(201);

    // 1. Provayder vaqtincha ishlamayapti
    const failRun = await outboxService.processOutboxEvents(async () => {
      throw new Error('SMS gateway timeout');
    });
    expect(failRun.failed).toBeGreaterThan(0);

    const pendingEvents = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT id, status, attempts, last_error FROM outbox_events ORDER BY created_at ASC`,
    );
    expect(pendingEvents.length).toBeGreaterThan(0);
    expect(pendingEvents[0].status).toBe(OutboxStatus.PENDING);
    expect(Number(pendingEvents[0].attempts)).toBe(1);
    expect(pendingEvents[0].last_error).toContain('SMS gateway timeout');

    // 2. Backoff vaqtini hozirga tushirib, qayta ishlatamiz -> DONE + notification yaratilishi kerak
    await queryAsSuperAdmin(
      ctx.dataSource,
      `UPDATE outbox_events SET process_after = now() - interval '1 second'`,
    );
    const successRun = await outboxService.processOutboxEvents();
    expect(successRun.succeeded).toBeGreaterThan(0);

    const doneEvents = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT status FROM outbox_events WHERE id = $1`,
      [pendingEvents[0].id],
    );
    expect(doneEvents[0].status).toBe(OutboxStatus.DONE);

    const notifications = await queryAsSuperAdmin(
      ctx.dataSource,
      `SELECT user_id, type FROM notifications WHERE user_id = $1`,
      [ctx.patient1Id],
    );
    expect(notifications.length).toBeGreaterThan(0);
  });

  it('AT-06 & RBAC: Socket.IO real-time hodisa va qayta ulanishda snapshot sinxronizatsiyasi + IDOR himoyasi', async () => {
    // RBAC / IDOR tekshiruvi
    const queueRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/queues/doctor/${ctx.doctor1Id}`)
      .set('Authorization', `Bearer ${ctx.tokens.registrar}`)
      .expect(200);
    const queueId = queueRes.body.queueId;

    // Patient call-next qila olmaydi (403)
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/call-next`)
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .expect(403);

    // Doctor 2 Doctor 1 navbatini boshqara olmaydi (403)
    await request(ctx.app.getHttpServer())
      .get(`/api/v1/queues/${queueId}`)
      .set('Authorization', `Bearer ${ctx.tokens.doctor2}`)
      .expect(403);

    // Patient 1 check-in (walk-in)
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/queues/${queueId}/check-in`)
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .send({})
      .expect(201);

    // Patient 1 ning snapshotida boshqa bemorlar PII yo'q, lekin o'zining myTicket bor
    const patientSnap = await request(ctx.app.getHttpServer())
      .get(`/api/v1/queues/${queueId}`)
      .set('Authorization', `Bearer ${ctx.tokens.patient1}`)
      .expect(200);
    expect(patientSnap.body.tickets).toBeUndefined();
    expect(patientSnap.body.myTicket.position).toBe(1);

    // Real-time Socket.IO sinovi (AT-06)
    await ctx.app.listen(0);
    const address = ctx.app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 3001;

    const socket: Socket = ioClient(`http://127.0.0.1:${port}`, {
      auth: { token: ctx.tokens.patient1 },
      transports: ['websocket'],
    });

    try {
      const initialSnap = await new Promise<any>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Socket snapshot timeout')), 5000);
        socket.once('connect', () => {
          socket.emit('queue.subscribe', { queueId });
        });
        socket.once('queue.snapshot', (data) => {
          clearTimeout(timer);
          resolve(data);
        });
        socket.once('connect_error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      expect(initialSnap.queueId).toBe(queueId);
      expect(initialSnap.myTicket.position).toBe(1);

      // Chaqiruv eventini kutish
      const calledPromise = new Promise<any>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('queue.patient.called timeout')), 5000);
        socket.once('queue.patient.called', (data) => {
          clearTimeout(timer);
          resolve(data);
        });
      });

      await request(ctx.app.getHttpServer())
        .post(`/api/v1/queues/${queueId}/call-next`)
        .set('Authorization', `Bearer ${ctx.tokens.doctor1}`)
        .expect(201);

      const calledPayload = await calledPromise;
      expect(calledPayload.queueId).toBe(queueId);
      expect(calledPayload.position).toBe(1);

      // Uzilib qayta ulanish (AT-06 reconnect)
      socket.disconnect();
      await new Promise((r) => setTimeout(r, 100));

      const reconnectedSnap = await new Promise<any>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Reconnect snapshot timeout')), 5000);
        socket.once('connect', () => {
          socket.emit('queue.subscribe', { queueId });
        });
        socket.once('queue.snapshot', (data) => {
          clearTimeout(timer);
          resolve(data);
        });
        socket.once('connect_error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
        socket.connect();
      });

      expect(reconnectedSnap.currentTicket.status).toBe(TicketStatus.CALLED);
      expect(reconnectedSnap.myTicket.status).toBe(TicketStatus.CALLED);
    } finally {
      socket.disconnect();
    }
  });
});
