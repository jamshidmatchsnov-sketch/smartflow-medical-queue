import * as dns from 'dns';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { RedactingLogger } from './common/logger/redacting-logger';

dns.setDefaultResultOrder('ipv4first');

async function bootstrap() {
  const logger = new RedactingLogger('SmartFlow', {
    logLevels:
      process.env.NODE_ENV === 'production'
        ? ['error', 'warn', 'log']
        : ['error', 'warn', 'log', 'debug'],
  });

  const app = await NestFactory.create(AppModule, { logger });

  // Profil rasmlari (<= 2 MB) uchun JSON limitini kengaytirish
  app.use(json({ limit: '4mb' }));
  app.use(urlencoded({ extended: true, limit: '4mb' }));

  // ─── Security Headers (Helmet + OSM tile CSP) ─────────────
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://tile.openstreetmap.org',
            'https://*.tile.openstreetmap.org',
          ],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'", 'ws:', 'wss:'],
        },
      },
    }),
  );

  // ─── Cookie parser ────────────────────────────────────────
  app.use(cookieParser(process.env.COOKIE_SECRET));

  // ─── Global exception filter ──────────────────────────────
  app.useGlobalFilters(new AllExceptionsFilter());

  // ─── Global validation pipe ───────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ─── Global prefix ────────────────────────────────────────
  app.setGlobalPrefix('api/v1');

  // ─── Strict CORS ──────────────────────────────────────────
  const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('CORS siyosati bo\'yicha ruxsat berilmagan'));
    },
    credentials: true,
  });

  // ─── Swagger / OpenAPI ────────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('SmartFlow API')
      .setDescription('Ko\'p klinikali onlayn qabul • Jonli navbat • Elektron tibbiy karta')
      .setVersion('1.0')
      .addBearerAuth()
      .addCookieAuth('access_token')
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  logger.log(`SmartFlow API ishga tushdi: port ${port}`);
}

void bootstrap();
