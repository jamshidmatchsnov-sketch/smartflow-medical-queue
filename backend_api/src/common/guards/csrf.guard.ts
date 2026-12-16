import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Request } from 'express';
import { timingSafeEqual } from 'crypto';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      return true;
    }

    const hasAccessCookie = Boolean(req.cookies?.['access_token']);
    const authHeader = req.headers?.authorization;
    const hasBearerHeader =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ');

    // Bearer header brauzer tomonidan avtomatik yuborilmaydi; CSRF faqat cookie-asosli mutatsiyalarga kerak
    if (!hasAccessCookie || hasBearerHeader) {
      return true;
    }

    const cookieToken = req.cookies?.['csrf_token'];
    const headerRaw = req.headers['x-csrf-token'];
    const headerToken = Array.isArray(headerRaw) ? headerRaw[0] : headerRaw;

    if (
      typeof cookieToken !== 'string' ||
      typeof headerToken !== 'string' ||
      !cookieToken ||
      cookieToken.length !== headerToken.length
    ) {
      throw new ForbiddenException('CSRF himoya tekshiruvidan o\'tmadi');
    }

    const a = Buffer.from(cookieToken, 'utf8');
    const b = Buffer.from(headerToken, 'utf8');
    if (!timingSafeEqual(a, b)) {
      throw new ForbiddenException('CSRF himoya tekshiruvidan o\'tmadi');
    }

    return true;
  }
}

