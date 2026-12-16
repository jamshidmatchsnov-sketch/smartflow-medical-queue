import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable, from, lastValueFrom } from 'rxjs';
import { DataSource } from 'typeorm';
import { DbContextService, rlsStorage } from '../../database/db-context.service';

@Injectable()
export class RlsTransactionInterceptor implements NestInterceptor {
  constructor(
    private readonly dataSource: DataSource,
    private readonly dbContext: DbContextService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    // Agar allaqachon ALS ichida bo'lsa, qayta ochmaymiz
    if (rlsStorage.getStore()?.entityManager) {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest();
    const user = req?.user as
      | { id?: string; sub?: string; role?: string; hospitalId?: string }
      | undefined;

    const meta = {
      userId: user?.id || user?.sub || '',
      role: user?.role || 'PUBLIC',
      hospitalId: user?.hospitalId || '',
    };

    return from(
      (async () => {
        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();

        try {
          await this.dbContext.applySessionContext(queryRunner.manager, meta);

          const result = await rlsStorage.run(
            {
              entityManager: queryRunner.manager,
              userId: meta.userId || undefined,
              role: meta.role,
              hospitalId: meta.hospitalId || undefined,
            },
            () => lastValueFrom(next.handle()),
          );

          await queryRunner.commitTransaction();
          return result;
        } catch (err) {
          if (queryRunner.isTransactionActive) {
            await queryRunner.rollbackTransaction();
          }
          throw err;
        } finally {
          await queryRunner.release();
        }
      })(),
    );
  }
}

