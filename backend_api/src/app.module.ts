import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { CorrelationIdMiddleware } from './common/middleware/correlation-id.middleware';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { SnakeNamingStrategy } from './database/snake-naming.strategy';
import { DatabaseModule } from './database/database.module';
import { SecurityModule } from './common/security/security.module';
import { RlsTransactionInterceptor } from './common/interceptors/rls-transaction.interceptor';
import { CsrfGuard } from './common/guards/csrf.guard';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { DoctorsModule } from './modules/doctors/doctors.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { QueuesModule } from './modules/queues/queues.module';
import { MedicalRecordsModule } from './modules/medical-records/medical-records.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OutboxModule } from './modules/outbox/outbox.module';
import { AdminModule } from './modules/admin/admin.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    // ─── Config ─────────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV === 'test' ? ['.env.test', '.env'] : ['.env'],
    }),

    // ─── Database (smartflow_app roli bilan, migrationsRun=false) ───
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const useSsl =
          config.get<string>('DB_SSL') === 'true' ||
          config.get<string>('NODE_ENV') === 'production';

        return {
          type: 'postgres',
          host: config.get<string>('DB_HOST', 'localhost'),
          port: config.get<number>('DB_PORT', 5432),
          username:
            config.get<string>('DB_APP_USER') || config.get<string>('DB_USER'),
          password:
            config.get<string>('DB_APP_PASSWORD') || config.get<string>('DB_PASSWORD'),
          database: config.get<string>('DB_NAME'),
          autoLoadEntities: true,
          migrationsRun: false, // Migratsiyalar faqat jadval egasi (smartflow) orqali CLI da yurgiziladi
          synchronize: false,
          namingStrategy: new SnakeNamingStrategy(),
          logging: ['error', 'warn'],
          ssl: useSsl
            ? {
                rejectUnauthorized:
                  config.get<string>('DB_SSL_REJECT_UNAUTHORIZED', 'true') !== 'false',
              }
            : false,
        };
      },
    }),

    // ─── Rate Limiting ──────────────────────────────────────
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: Number(config.get<number>('THROTTLE_TTL', 60000)),
          limit: Number(config.get<number>('THROTTLE_LIMIT', 60)),
        },
      ],
    }),

    // ─── Background jobs & Core security/DB context ─────────
    ScheduleModule.forRoot(),
    DatabaseModule,
    SecurityModule,

    // ─── Feature modules ────────────────────────────────────
    AuthModule,
    UsersModule,
    DoctorsModule,
    AppointmentsModule,
    QueuesModule,
    MedicalRecordsModule,
    NotificationsModule,
    OutboxModule,
    AdminModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: CsrfGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: RlsTransactionInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
