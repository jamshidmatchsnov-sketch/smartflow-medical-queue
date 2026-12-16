import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { redactSensitiveText } from '../logger/redacting-logger';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Server ichki xatoligi';

    const rawCorr = request.headers['x-correlation-id'];
    const correlationId = Array.isArray(rawCorr)
      ? rawCorr[0]
      : rawCorr || 'no-correlation-id';

    const safeUrl = redactSensitiveText(request.url);

    const errorResponse = {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: safeUrl,
      correlationId,
      error: typeof message === 'object' ? message : { message },
    };

    if (status >= 500) {
      this.logger.error(
        `[${correlationId}] ${request.method} ${safeUrl} - ${redactSensitiveText(JSON.stringify(errorResponse))}`,
        exception instanceof Error ? redactSensitiveText(exception.stack) : undefined,
      );
    } else {
      this.logger.warn(
        `[${correlationId}] ${request.method} ${safeUrl} - Status ${status}`,
      );
    }

    response.status(status).json(errorResponse);
  }
}
