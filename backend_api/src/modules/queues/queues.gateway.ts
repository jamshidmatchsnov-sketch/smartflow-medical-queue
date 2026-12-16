import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger, UnauthorizedException, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Server, Socket } from 'socket.io';
import { UsersService } from '../users/users.service';
import { Doctor } from '../doctors/doctor.entity';
import { Queue } from './queue.entity';
import { QueueTicket } from './queue-ticket.entity';
import { QueueSnapshot, QueueSnapshotService, getTashkentDateString } from './queue-snapshot.service';
import { TicketStatus, UserRole, UserStatus } from '../../common/enums';
import { DbContextService } from '../../database/db-context.service';

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class QueuesGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(QueuesGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly snapshotService: QueueSnapshotService,
    @InjectRepository(Doctor)
    private readonly doctorRepoFallback: Repository<Doctor>,
    @InjectRepository(Queue)
    private readonly queueRepoFallback: Repository<Queue>,
    @InjectRepository(QueueTicket)
    private readonly ticketRepoFallback: Repository<QueueTicket>,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private get doctorRepo(): Repository<Doctor> {
    return this.dbContext ? this.dbContext.getRepository(Doctor, this.doctorRepoFallback) : this.doctorRepoFallback;
  }

  private get queueRepo(): Repository<Queue> {
    return this.dbContext ? this.dbContext.getRepository(Queue, this.queueRepoFallback) : this.queueRepoFallback;
  }

  private get ticketRepo(): Repository<QueueTicket> {
    return this.dbContext ? this.dbContext.getRepository(QueueTicket, this.ticketRepoFallback) : this.ticketRepoFallback;
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }

    const authHeader = client.handshake.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }

    const cookieHeader = client.handshake.headers?.cookie;
    if (typeof cookieHeader === 'string') {
      const match = cookieHeader.match(/(?:^|;\s*)access_token=([^;]+)/);
      if (match && match[1]) {
        return decodeURIComponent(match[1]);
      }
    }

    return null;
  }

  handleConnection(client: Socket) {
    client.data.authPromise = this.authenticateClient(client);
    return client.data.authPromise;
  }

  private async authenticateClient(client: Socket) {
    try {
      const token = this.extractToken(client);
      if (!token) {
        throw new UnauthorizedException('Token topilmadi');
      }

      const payload = this.jwtService.verify<{ sub: string; role: UserRole }>(token);
      const user = this.usersService.findByIdForJwt
        ? await this.usersService.findByIdForJwt(payload.sub)
        : await this.usersService.findById(payload.sub);

      if (!user || user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('Foydalanuvchi faol emas');
      }

      client.data.user = {
        id: user.id,
        sub: user.id,
        role: user.role,
        hospitalId: user.hospitalId,
      };
      await client.join(`user:${user.id}`);
      this.logger.debug(`WS connected: role=${user.role} socket=${client.id}`);
    } catch {
      client.emit('error', { message: 'Autentifikatsiya talab qilinadi' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`WS disconnected: socket=${client.id}`);
  }

  @SubscribeMessage('queue.subscribe')
  async handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { queueId?: string; doctorId?: string },
  ) {
    if (client.data.authPromise) {
      await client.data.authPromise;
    }

    const user = client.data.user as
      | { id: string; role: UserRole; hospitalId?: string }
      | undefined;

    if (!user) {
      client.emit('error', { message: 'Autentifikatsiya talab qilinadi' });
      return;
    }

    const executeSubscribe = async (): Promise<
      | { error: string }
      | { queue: Queue; isStaff: boolean; snapshot: QueueSnapshot }
    > => {
      let queue: Queue | null = null;
      if (body?.queueId) {
        queue = await this.queueRepo.findOne({ where: { id: body.queueId } });
      } else if (body?.doctorId) {
        const today = getTashkentDateString();
        queue = await this.queueRepo.findOne({
          where: { doctorId: body.doctorId, serviceDate: today },
        });
      }

      if (!queue) {
        return { error: 'Navbat topilmadi' };
      }

      const isStaff = [
        UserRole.DOCTOR,
        UserRole.REGISTRAR,
        UserRole.HOSPITAL_ADMIN,
        UserRole.SUPER_ADMIN,
      ].includes(user.role);

      if (user.role === UserRole.DOCTOR) {
        const doc = await this.doctorRepo.findOne({ where: { userId: user.id } });
        if (!doc || doc.id !== queue.doctorId) {
          return { error: 'Boshqa shifokor navbatiga ulanish taqiqlanadi' };
        }
      } else if (
        [UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN].includes(user.role) &&
        user.hospitalId !== queue.hospitalId
      ) {
        return { error: 'Boshqa klinika navbatiga ulanish taqiqlanadi' };
      }

      const snapshot = await this.snapshotService.getSnapshot(queue.id, user);
      return { queue, isStaff, snapshot };
    };

    const res = this.dbContext
      ? await this.dbContext.runWithContext(
          { userId: user.id, role: user.role, hospitalId: user.hospitalId },
          executeSubscribe,
        )
      : await executeSubscribe();

    if ('error' in res) {
      client.emit('error', { message: res.error });
      return;
    }

    await client.join(`queue:${res.queue.id}`);
    if (res.isStaff) {
      await client.join(`queue:${res.queue.id}:staff`);
    }

    client.emit('queue.snapshot', res.snapshot);
  }

  @SubscribeMessage('queue.unsubscribe')
  async handleUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { queueId?: string },
  ) {
    if (body?.queueId) {
      await client.leave(`queue:${body.queueId}`);
      await client.leave(`queue:${body.queueId}:staff`);
    }
  }

  async broadcastQueueSnapshot(queueId: string, hospitalId?: string): Promise<void> {
    if (!this.server) return;

    const runBroadcast = async () => {
      const staffSnapshot = await this.snapshotService.getSnapshot(queueId, {
        role: UserRole.HOSPITAL_ADMIN,
      });
      this.server.to(`queue:${queueId}:staff`).emit('queue.snapshot', staffSnapshot);

      const publicSnapshot = await this.snapshotService.getSnapshot(queueId, {
        role: UserRole.PATIENT,
      });
      this.server
        .to(`queue:${queueId}`)
        .except(`queue:${queueId}:staff`)
        .emit('queue.snapshot', publicSnapshot);

      // Har bir faol bemorga shaxsiy myTicket bilan yangilangan snapshot
      const activeTickets = await this.ticketRepo.find({
        where: [
          { queueId, status: TicketStatus.WAITING },
          { queueId, status: TicketStatus.CALLED },
          { queueId, status: TicketStatus.IN_PROGRESS },
        ],
      });
      const notifiedPatients = new Set<string>();
      for (const t of activeTickets) {
        if (notifiedPatients.has(t.patientId)) continue;
        notifiedPatients.add(t.patientId);
        const personalSnapshot = await this.snapshotService.getSnapshot(queueId, {
          id: t.patientId,
          role: UserRole.PATIENT,
        });
        this.server.to(`user:${t.patientId}`).emit('queue.snapshot', personalSnapshot);
      }
    };

    if (this.dbContext) {
      const existingStore = this.dbContext.getStore();
      if (
        existingStore &&
        [
          'HOSPITAL_ADMIN',
          'REGISTRAR',
          'DOCTOR',
          'DIRECTOR',
          'SUPER_ADMIN',
          'HOSPITAL_WORKER',
        ].includes(existingStore.role)
      ) {
        await runBroadcast();
        return;
      }

      let resolvedHospitalId = hospitalId || existingStore?.hospitalId;
      if (!resolvedHospitalId) {
        const q = await this.queueRepo.findOne({ where: { id: queueId } });
        resolvedHospitalId = q?.hospitalId;
      }
      if (resolvedHospitalId) {
        await this.dbContext.runWithContext(
          { role: 'HOSPITAL_WORKER', hospitalId: resolvedHospitalId },
          runBroadcast,
        );
        return;
      }
    }

    await runBroadcast();
  }

  emitTicketUpdated(
    queueId: string,
    patientId: string,
    payload: {
      queueId: string;
      ticketId: string;
      status: TicketStatus;
      position: number;
    },
  ) {
    if (!this.server) return;
    this.server.to(`queue:${queueId}:staff`).emit('queue.ticket.updated', payload);
    this.server.to(`user:${patientId}`).emit('queue.ticket.updated', payload);
  }

  emitQueueReordered(
    queueId: string,
    changedTickets: Array<{
      ticketId: string;
      oldPosition: number;
      newPosition: number | null;
      status: string;
    }>,
  ) {
    if (!this.server) return;
    this.server.to(`queue:${queueId}`).emit('queue.reordered', {
      queueId,
      changedTickets,
      serverTimestamp: new Date().toISOString(),
    });
  }

  emitPatientCalled(
    patientId: string,
    queueId: string,
    payload: {
      queueId: string;
      ticketId: string;
      position: number;
      roomNumber?: string | null;
      doctorName: string;
    },
  ) {
    if (!this.server) return;
    this.server.to(`user:${patientId}`).emit('queue.patient.called', payload);
    this.server.to(`queue:${queueId}:staff`).emit('queue.patient.called', payload);
  }

  emitAppointmentUpdated(
    patientId: string,
    queueId: string,
    payload: {
      appointmentId: string;
      status: string;
      scheduledStart?: Date | null;
    },
  ) {
    if (!this.server) return;
    this.server.to(`user:${patientId}`).emit('appointment.updated', payload);
    this.server.to(`queue:${queueId}:staff`).emit('appointment.updated', payload);
  }

  emitNotificationCreated(
    userId: string,
    payload: {
      id: string;
      type: string;
      titleUz?: string;
      titleRu?: string;
      bodyUz?: string;
      bodyRu?: string;
      createdAt: Date;
    },
  ) {
    if (!this.server) return;
    this.server.to(`user:${userId}`).emit('notification.created', payload);
  }
}
