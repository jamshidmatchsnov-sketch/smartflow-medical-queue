import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './user.entity';
import { UserRole, UserStatus } from '../../common/enums';
import { DbContextService } from '../../database/db-context.service';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private get repo(): Repository<User> {
    return this.dbContext
      ? this.dbContext.getRepository(User, this.userRepository)
      : this.userRepository;
  }

  private mapDbRowToUser(row: any, includePassword = false): User {
    const user = new User();
    user.id = row.id;
    user.phone = row.phone;
    user.login = row.login ?? undefined;
    user.fullName = row.full_name;
    user.firstName = row.first_name ?? undefined;
    user.lastName = row.last_name ?? undefined;
    user.avatarUrl = row.avatar_url ?? undefined;
    user.role = row.role;
    user.status = row.status;
    user.hospitalId = row.hospital_id ?? undefined;
    user.telegramId = row.telegram_id ?? undefined;
    user.telegramUserId = row.telegram_user_id ?? undefined;
    user.telegramChatId = row.telegram_chat_id ?? undefined;
    user.consentAcceptedAt = row.consent_accepted_at ?? undefined;
    user.consentAt = row.consent_at ?? undefined;
    user.phoneVerifiedAt = row.phone_verified_at ?? undefined;
    user.mustChangePassword = Boolean(row.must_change_password);
    user.createdAt = row.created_at;
    user.updatedAt = row.updated_at;
    if (includePassword && row.password_hash) {
      user.passwordHash = row.password_hash;
    }
    return user;
  }

  async findById(id: string): Promise<User | null> {
    return this.repo.findOne({ where: { id } });
  }

  async findByIdForJwt(id: string): Promise<User | null> {
    if (!this.dbContext) return this.findById(id);
    const rows = await this.dbContext.query<any[]>(
      `SELECT * FROM auth_find_user_for_jwt($1)`,
      [id],
    );
    return rows.length ? this.mapDbRowToUser(rows[0]) : null;
  }

  async findByPhone(phone: string, includePassword = false): Promise<User | null> {
    if (includePassword) {
      return this.findByPhoneForLogin(phone);
    }
    if (this.dbContext && !this.dbContext.getStore()) {
      return this.findByPhonePublic(phone);
    }
    return this.repo.createQueryBuilder('user').where('user.phone = :phone', { phone }).getOne();
  }

  async findByPhoneForLogin(phone: string): Promise<User | null> {
    if (!this.dbContext) {
      return this.userRepository
        .createQueryBuilder('user')
        .where('user.phone = :phone', { phone })
        .addSelect('user.passwordHash')
        .getOne();
    }
    const rows = await this.dbContext.query<any[]>(
      `SELECT * FROM auth_find_user_for_login($1)`,
      [phone],
    );
    return rows.length ? this.mapDbRowToUser(rows[0], true) : null;
  }

  async findByPhonePublic(phone: string): Promise<User | null> {
    if (!this.dbContext) return this.repo.findOne({ where: { phone } });
    const rows = await this.dbContext.query<any[]>(
      `SELECT * FROM auth_find_user_by_phone($1)`,
      [phone],
    );
    return rows.length ? this.mapDbRowToUser(rows[0]) : null;
  }

  async findByTelegramIdPublic(telegramId: string): Promise<User | null> {
    if (!this.dbContext) return this.repo.findOne({ where: { telegramId } });
    const rows = await this.dbContext.query<any[]>(
      `SELECT * FROM auth_find_user_by_telegram($1)`,
      [telegramId],
    );
    return rows.length ? this.mapDbRowToUser(rows[0]) : null;
  }

  async create(data: {
    phone: string;
    fullName: string;
    passwordHash?: string;
    role?: UserRole;
    hospitalId?: string;
    consentAcceptedAt?: Date;
  }): Promise<User> {
    if (
      this.dbContext &&
      (!data.role || data.role === UserRole.PATIENT) &&
      !data.hospitalId
    ) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT * FROM auth_create_patient($1, $2, $3, $4)`,
        [
          data.phone,
          data.fullName,
          data.passwordHash ?? null,
          data.consentAcceptedAt ?? null,
        ],
      );
      return this.mapDbRowToUser(rows[0]);
    }

    const user = this.repo.create({
      phone: data.phone,
      fullName: data.fullName,
      passwordHash: data.passwordHash,
      role: data.role || UserRole.PATIENT,
      status: UserStatus.ACTIVE,
      hospitalId: data.hospitalId,
      consentAcceptedAt: data.consentAcceptedAt,
    });
    return this.repo.save(user);
  }

  async updateVerificationPublic(
    id: string,
    telegramId?: string,
    consentAcceptedAt?: Date,
  ): Promise<void> {
    if (!this.dbContext) {
      await this.repo.update(id, { telegramId, consentAcceptedAt });
      return;
    }
    await this.dbContext.query(
      `SELECT auth_update_user_verification($1, $2, $3)`,
      [id, telegramId ?? null, consentAcceptedAt ?? null],
    );
  }

  async update(id: string, data: Partial<User>): Promise<User> {
    await this.repo.update(id, data);
    const updated = await this.findById(id);
    if (!updated) {
      throw new Error('Foydalanuvchi topilmadi');
    }
    return updated;
  }

  async searchPatients(
    search?: string,
    limit = 25,
  ): Promise<Pick<User, 'id' | 'phone' | 'fullName' | 'status'>[]> {
    const qb = this.repo
      .createQueryBuilder('u')
      .select(['u.id', 'u.phone', 'u.fullName', 'u.status'])
      .where('u.role = :role', { role: UserRole.PATIENT })
      .andWhere('u.status = :status', { status: UserStatus.ACTIVE });

    if (search && search.trim()) {
      qb.andWhere('(u.fullName ILIKE :q OR u.phone ILIKE :q)', {
        q: `%${search.trim()}%`,
      });
    }

    return qb.orderBy('u.fullName', 'ASC').take(limit).getMany();
  }
}
