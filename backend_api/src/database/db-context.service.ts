import { AsyncLocalStorage } from 'async_hooks';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, EntityTarget, ObjectLiteral, Repository } from 'typeorm';

export interface RlsContextMeta {
  userId?: string;
  role: string;
  hospitalId?: string;
}

export interface RlsStore extends RlsContextMeta {
  entityManager: EntityManager;
}

export const rlsStorage = new AsyncLocalStorage<RlsStore>();

@Injectable()
export class DbContextService {
  constructor(private readonly dataSource: DataSource) {}

  getStore(): RlsStore | undefined {
    return rlsStorage.getStore();
  }

  getManager(): EntityManager {
    return rlsStorage.getStore()?.entityManager ?? this.dataSource.manager;
  }

  getRepository<T extends ObjectLiteral>(
    entity: EntityTarget<T>,
    fallback: Repository<T>,
  ): Repository<T> {
    const em = rlsStorage.getStore()?.entityManager;
    return em ? em.getRepository(entity) : fallback;
  }

  async query<T = any>(sql: string, parameters?: any[]): Promise<T> {
    const em = rlsStorage.getStore()?.entityManager;
    if (em) {
      return em.query(sql, parameters);
    }
    return this.dataSource.query(sql, parameters);
  }

  async applySessionContext(em: EntityManager, meta: RlsContextMeta): Promise<void> {
    await em.query(
      `SELECT
         set_config('app.current_user_id', $1, true),
         set_config('app.current_role', $2, true),
         set_config('app.current_hospital_id', $3, true)`,
      [meta.userId || '', meta.role || 'PUBLIC', meta.hospitalId || ''],
    );
  }

  async runWithContext<T>(
    meta: RlsContextMeta,
    fn: (em: EntityManager) => Promise<T>,
    isolationLevel?: 'READ COMMITTED' | 'SERIALIZABLE',
  ): Promise<T> {
    const runner = async (em: EntityManager) => {
      await this.applySessionContext(em, meta);
      return rlsStorage.run(
        {
          entityManager: em,
          userId: meta.userId,
          role: meta.role,
          hospitalId: meta.hospitalId,
        },
        () => fn(em),
      );
    };

    if (isolationLevel) {
      return this.dataSource.transaction(isolationLevel, runner);
    }
    return this.dataSource.transaction(runner);
  }

  async runInTransaction<T>(
    fn: (em: EntityManager) => Promise<T>,
    isolationLevel?: 'READ COMMITTED' | 'SERIALIZABLE',
  ): Promise<T> {
    const store = rlsStorage.getStore();

    if (store?.entityManager) {
      if (isolationLevel === 'SERIALIZABLE') {
        // SERIALIZABLE isolation yangi tranzaksiya talab qiladi — mavjud kontekstni saqlab qayta o'rnatamiz
        return this.runWithContext(
          {
            userId: store.userId,
            role: store.role,
            hospitalId: store.hospitalId,
          },
          fn,
          'SERIALIZABLE',
        );
      }

      return store.entityManager.transaction(async (childEm) => {
        return rlsStorage.run(
          {
            entityManager: childEm,
            userId: store.userId,
            role: store.role,
            hospitalId: store.hospitalId,
          },
          () => fn(childEm),
        );
      });
    }

    const fallbackMeta: RlsContextMeta = {
      userId: store?.userId,
      role: store?.role || 'PUBLIC',
      hospitalId: store?.hospitalId,
    };

    return this.runWithContext(fallbackMeta, fn, isolationLevel);
  }
}

