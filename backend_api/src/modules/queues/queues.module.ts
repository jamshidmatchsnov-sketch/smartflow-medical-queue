import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Queue } from './queue.entity';
import { QueueTicket } from './queue-ticket.entity';
import { QueueEvent } from './queue-event.entity';
import { Doctor } from '../doctors/doctor.entity';
import { DoctorScheduleTemplate } from '../doctors/doctor-schedule-template.entity';
import { Appointment } from '../appointments/appointment.entity';
import { User } from '../users/user.entity';
import { AuditLog } from '../admin/audit-log.entity';
import { Hospital } from '../admin/hospital.entity';
import { Service } from '../admin/service.entity';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { OutboxModule } from '../outbox/outbox.module';
import { QueueSnapshotService } from './queue-snapshot.service';
import { QueuesGateway } from './queues.gateway';
import { QueuesService } from './queues.service';
import { QueuesController } from './queues.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Queue,
      QueueTicket,
      QueueEvent,
      Doctor,
      DoctorScheduleTemplate,
      Appointment,
      User,
      AuditLog,
      Hospital,
      Service,
    ]),
    AuthModule,
    UsersModule,
    forwardRef(() => OutboxModule),
  ],
  controllers: [QueuesController],
  providers: [QueueSnapshotService, QueuesGateway, QueuesService],
  exports: [QueueSnapshotService, QueuesGateway, QueuesService, TypeOrmModule],
})
export class QueuesModule {}
