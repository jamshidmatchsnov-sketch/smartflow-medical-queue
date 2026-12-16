import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import * as argon2 from 'argon2';
import { Hospital } from './hospital.entity';
import { HospitalSpecialty } from './hospital-specialty.entity';
import { AuditLog } from './audit-log.entity';
import { User } from '../users/user.entity';
import { Doctor } from '../doctors/doctor.entity';
import { Specialty } from '../doctors/specialty.entity';
import { Appointment } from '../appointments/appointment.entity';
import { DbContextService } from '../../database/db-context.service';
import {
  HospitalStatus,
  UserRole,
  UserStatus,
  VerificationMethod,
} from '../../common/enums';
import { normalizeUzPhone } from '../../common/utils/phone.util';
import { generateTemporaryPassword } from '../../common/utils/password.util';
import { CreateHospitalBySuperAdminDto } from './dto/create-hospital-by-super-admin.dto';
import { UpdateHospitalStatusDto } from './dto/update-hospital-status.dto';
import { UpdateHospitalDto } from './dto/update-hospital.dto';
import { CreateSpecialtyDto, UpdateSpecialtyDto } from './dto/specialty.dto';
import type { AdminActorUser } from './admin.service';

@Injectable()
export class SuperAdminService {
  constructor(
    @InjectRepository(Hospital)
    private readonly hospitalRepoFallback: Repository<Hospital>,
    @InjectRepository(HospitalSpecialty)
    private readonly hospitalSpecRepoFallback: Repository<HospitalSpecialty>,
    @InjectRepository(User)
    private readonly userRepoFallback: Repository<User>,
    @InjectRepository(Doctor)
    private readonly doctorRepoFallback: Repository<Doctor>,
    @InjectRepository(Specialty)
    private readonly specialtyRepoFallback: Repository<Specialty>,
    @InjectRepository(Appointment)
    private readonly appointmentRepoFallback: Repository<Appointment>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepoFallback: Repository<AuditLog>,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private get hospitalRepo(): Repository<Hospital> {
    return this.dbContext
      ? this.dbContext.getRepository(Hospital, this.hospitalRepoFallback)
      : this.hospitalRepoFallback;
  }

  private get hospitalSpecRepo(): Repository<HospitalSpecialty> {
    return this.dbContext
      ? this.dbContext.getRepository(HospitalSpecialty, this.hospitalSpecRepoFallback)
      : this.hospitalSpecRepoFallback;
  }

  private get userRepo(): Repository<User> {
    return this.dbContext
      ? this.dbContext.getRepository(User, this.userRepoFallback)
      : this.userRepoFallback;
  }

  private get doctorRepo(): Repository<Doctor> {
    return this.dbContext
      ? this.dbContext.getRepository(Doctor, this.doctorRepoFallback)
      : this.doctorRepoFallback;
  }

  private get specialtyRepo(): Repository<Specialty> {
    return this.dbContext
      ? this.dbContext.getRepository(Specialty, this.specialtyRepoFallback)
      : this.specialtyRepoFallback;
  }

  private get appointmentRepo(): Repository<Appointment> {
    return this.dbContext
      ? this.dbContext.getRepository(Appointment, this.appointmentRepoFallback)
      : this.appointmentRepoFallback;
  }

  private get auditLogRepo(): Repository<AuditLog> {
    return this.dbContext
      ? this.dbContext.getRepository(AuditLog, this.auditLogRepoFallback)
      : this.auditLogRepoFallback;
  }

  private async writeAudit(params: {
    actor: AdminActorUser;
    action: string;
    resource: string;
    resourceId?: string;
    hospitalId?: string;
    details?: Record<string, any>;
  }) {
    const actorId = params.actor.id || params.actor.sub;
    const entry = this.auditLogRepo.create({
      actorId,
      actorRole: params.actor.role,
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId,
      hospitalId: params.hospitalId,
      details: params.details,
    });
    await this.auditLogRepo.save(entry);
  }

  // ── 1. Dashboard statistikasi ──────────────────────────────────────────

  async getDashboard() {
    const [hospitals, patientsCount, appointmentsCount, doctorsCount, specialtiesCount] =
      await Promise.all([
        this.hospitalRepo.find({ select: { id: true, status: true } }),
        this.userRepo.count({ where: { role: UserRole.PATIENT } }),
        this.appointmentRepo.count(),
        this.doctorRepo.count({ where: { isActive: true } }),
        this.specialtyRepo.count({ where: { isActive: true } }),
      ]);

    const clinicsByStatus = {
      total: hospitals.length,
      ACTIVE: 0,
      PENDING: 0,
      SUSPENDED: 0,
      REJECTED: 0,
    };

    for (const h of hospitals) {
      if (h.status in clinicsByStatus) {
        clinicsByStatus[h.status] += 1;
      }
    }

    return {
      clinics: clinicsByStatus,
      patientsCount,
      appointmentsCount,
      doctorsCount,
      specialtiesCount,
    };
  }

  // ── 2. Klinikalar ro'yxati (status filtri + qidiruv) ──────────────────

  async listHospitals(status?: string, search?: string) {
    const qb = this.hospitalRepo.createQueryBuilder('h').orderBy('h.createdAt', 'DESC');

    if (status && Object.values(HospitalStatus).includes(status as HospitalStatus)) {
      qb.andWhere('h.status = :status', { status });
    }

    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      qb.andWhere(
        '(h.name ILIKE :q OR h.phone ILIKE :q OR h.stir ILIKE :q OR h.address ILIKE :q OR h.region ILIKE :q)',
        { q },
      );
    }

    const hospitals = await qb.getMany();
    if (!hospitals.length) return [];

    const hospitalIds = hospitals.map((h) => h.id);
    const [admins, hospitalSpecs, doctorRows, appointmentRows] = await Promise.all([
      this.userRepo.find({
        where: { hospitalId: In(hospitalIds), role: UserRole.HOSPITAL_ADMIN },
        select: {
          id: true,
          hospitalId: true,
          fullName: true,
          firstName: true,
          lastName: true,
          phone: true,
          login: true,
          status: true,
          mustChangePassword: true,
        },
      }),
      this.hospitalSpecRepo.find({
        where: { hospitalId: In(hospitalIds) },
        relations: { specialty: true },
      }),
      this.doctorRepo
        .createQueryBuilder('d')
        .select('d.hospitalId', 'hospitalId')
        .addSelect('COUNT(*)::int', 'cnt')
        .where('d.hospitalId IN (:...ids)', { ids: hospitalIds })
        .andWhere('d.isActive = true')
        .groupBy('d.hospitalId')
        .getRawMany<{ hospitalId: string; cnt: number }>(),
      this.appointmentRepo
        .createQueryBuilder('a')
        .select('a.hospitalId', 'hospitalId')
        .addSelect('COUNT(*)::int', 'cnt')
        .where('a.hospitalId IN (:...ids)', { ids: hospitalIds })
        .groupBy('a.hospitalId')
        .getRawMany<{ hospitalId: string; cnt: number }>(),
    ]);

    const adminByHospital = new Map<string, Partial<User>>();
    for (const adm of admins) {
      if (adm.hospitalId) adminByHospital.set(adm.hospitalId, adm);
    }

    const specsByHospital = new Map<string, Array<{ id: string; nameUz: string; nameRu: string }>>();
    for (const hs of hospitalSpecs) {
      if (!hs.specialty) continue;
      const list = specsByHospital.get(hs.hospitalId) || [];
      list.push({
        id: hs.specialty.id,
        nameUz: hs.specialty.nameUz,
        nameRu: hs.specialty.nameRu,
      });
      specsByHospital.set(hs.hospitalId, list);
    }

    const docsCountMap = new Map(doctorRows.map((r) => [r.hospitalId, Number(r.cnt)]));
    const apptsCountMap = new Map(appointmentRows.map((r) => [r.hospitalId, Number(r.cnt)]));

    return hospitals.map((h) => ({
      ...h,
      admin: adminByHospital.get(h.id) || null,
      specialties: specsByHospital.get(h.id) || [],
      specialtyIds: (specsByHospital.get(h.id) || []).map((s) => s.id),
      doctorsCount: docsCountMap.get(h.id) || 0,
      appointmentsCount: apptsCountMap.get(h.id) || 0,
    }));
  }

  // ── 3. SUPER_ADMIN tomonidan klinika qo'shish (JOYIDA, ACTIVE, temp parol) ─

  async createHospitalBySuperAdmin(
    dto: CreateHospitalBySuperAdminDto,
    actor: AdminActorUser,
  ) {
    const normalizedAdminPhone = normalizeUzPhone(dto.adminPhone);
    if (!normalizedAdminPhone) {
      throw new BadRequestException(
        'Klinika admini telefon raqami noto\'g\'ri formatda (+998XXXXXXXXX)',
      );
    }

    const normalizedClinicPhone = normalizeUzPhone(dto.phone) || dto.phone.trim();

    // Admin telefoni band emasligini tekshirish
    const existingAdmin = await this.userRepo.findOne({
      where: { phone: normalizedAdminPhone },
    });
    if (existingAdmin) {
      throw new ConflictException(
        'Ushbu telefon raqamli foydalanuvchi tizimda allaqachon mavjud',
      );
    }

    // Admin logini (sukut bo'yicha shifoxona nomi)
    const assignedLogin = (dto.adminLogin?.trim() || dto.name.trim()).slice(0, 150);
    const existingLogin = await this.userRepo
      .createQueryBuilder('u')
      .where('LOWER(TRIM(u.login)) = LOWER(TRIM(:login))', { login: assignedLogin })
      .getOne();
    if (existingLogin) {
      throw new ConflictException(
        'Ushbu login boshqa foydalanuvchiga biriktirilgan. Boshqa login kiriting.',
      );
    }

    // STIR takrorlanmasligini tekshirish
    if (dto.stir) {
      const existingStir = await this.hospitalRepo.findOne({ where: { stir: dto.stir } });
      if (existingStir) {
        throw new ConflictException('Ushbu STIR raqamli klinika allaqachon ro\'yxatdan o\'tgan');
      }
    }

    const actorId = actor.id || actor.sub;
    const hospital = this.hospitalRepo.create({
      name: dto.name.trim(),
      phone: normalizedClinicPhone,
      stir: dto.stir,
      address: dto.address.trim(),
      latitude: dto.latitude,
      longitude: dto.longitude,
      region: dto.region?.trim(),
      district: dto.district?.trim(),
      email: dto.email?.trim(),
      descriptionUz: dto.descriptionUz?.trim(),
      descriptionRu: dto.descriptionRu?.trim(),
      workingHours: dto.workingHours,
      is24Hours: dto.is24Hours ?? false,
      timezone: 'Asia/Tashkent',
      status: HospitalStatus.ACTIVE,
      isActive: true,
      verificationMethod: VerificationMethod.JOYIDA,
      createdBySuperAdmin: true,
      verifiedById: actorId,
      verifiedAt: new Date(),
    });
    const savedHospital = await this.hospitalRepo.save(hospital);

    // Yo'nalishlarni bog'lash
    if (dto.specialtyIds && dto.specialtyIds.length > 0) {
      const uniqueIds = Array.from(new Set(dto.specialtyIds));
      const existingSpecs = await this.specialtyRepo.find({ where: { id: In(uniqueIds) } });
      const links = existingSpecs.map((s) =>
        this.hospitalSpecRepo.create({
          hospitalId: savedHospital.id,
          specialtyId: s.id,
        }),
      );
      if (links.length > 0) {
        await this.hospitalSpecRepo.save(links);
      }
    }

    // Agar Super Admin o'zi parol kiritgan bo'lsa mustChangePassword=false, aks holda bir martalik vaqtinchalik parol
    const hasCustomPassword = Boolean(dto.adminPassword && dto.adminPassword.trim().length >= 8);
    const rawPassword = hasCustomPassword
      ? dto.adminPassword!.trim()
      : generateTemporaryPassword(12);
    const passwordHash = await argon2.hash(rawPassword, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16,
      timeCost: 3,
    });

    const firstName = dto.adminFirstName.trim();
    const lastName = dto.adminLastName.trim();
    const adminUser = this.userRepo.create({
      phone: normalizedAdminPhone,
      login: assignedLogin,
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`,
      passwordHash,
      role: UserRole.HOSPITAL_ADMIN,
      status: UserStatus.ACTIVE,
      hospitalId: savedHospital.id,
      mustChangePassword: !hasCustomPassword,
    });
    const savedAdmin = await this.userRepo.save(adminUser);
    delete savedAdmin.passwordHash;

    await this.writeAudit({
      actor,
      action: 'SUPER_ADMIN_CREATE_HOSPITAL',
      resource: 'hospitals',
      resourceId: savedHospital.id,
      hospitalId: savedHospital.id,
      details: {
        hospitalName: savedHospital.name,
        verificationMethod: VerificationMethod.JOYIDA,
        status: HospitalStatus.ACTIVE,
        createdBySuperAdmin: true,
        adminUserId: savedAdmin.id,
      },
    });

    return {
      hospital: savedHospital,
      admin: {
        id: savedAdmin.id,
        fullName: savedAdmin.fullName,
        firstName: savedAdmin.firstName,
        lastName: savedAdmin.lastName,
        phone: savedAdmin.phone,
        login: savedAdmin.login,
        role: savedAdmin.role,
        hospitalId: savedAdmin.hospitalId,
        mustChangePassword: savedAdmin.mustChangePassword,
      },
      temporaryPassword: rawPassword,
    };
  }

  // ── 4. Klinika holatini o'zgartirish (ACTIVE / SUSPENDED / REJECTED) ───

  async updateHospitalStatus(
    id: string,
    dto: UpdateHospitalStatusDto,
    actor: AdminActorUser,
  ) {
    const hospital = await this.hospitalRepo.findOne({ where: { id } });
    if (!hospital) {
      throw new NotFoundException('Klinika topilmadi');
    }

    if (dto.status === HospitalStatus.REJECTED && !dto.rejectionReason?.trim()) {
      throw new BadRequestException('Rad etish sababi kiritilishi shart');
    }

    const previousStatus = hospital.status;
    hospital.status = dto.status;
    hospital.isActive = dto.status === HospitalStatus.ACTIVE;
    hospital.rejectionReason =
      dto.status === HospitalStatus.REJECTED ? dto.rejectionReason!.trim() : undefined;

    if (dto.status === HospitalStatus.ACTIVE && !hospital.verifiedAt) {
      hospital.verifiedById = actor.id || actor.sub;
      hospital.verifiedAt = new Date();
    }

    const updated = await this.hospitalRepo.save(hospital);

    await this.writeAudit({
      actor,
      action: 'SUPER_ADMIN_CHANGE_HOSPITAL_STATUS',
      resource: 'hospitals',
      resourceId: updated.id,
      hospitalId: updated.id,
      details: {
        hospitalName: updated.name,
        from: previousStatus,
        to: updated.status,
        rejectionReason: updated.rejectionReason || null,
      },
    });

    return updated;
  }

  // ── 5. Istalgan klinikani tahrirlash (audit log bilan) ─────────────────

  async updateHospital(
    id: string,
    dto: UpdateHospitalDto,
    actor: AdminActorUser,
  ) {
    const hospital = await this.hospitalRepo.findOne({ where: { id } });
    if (!hospital) {
      throw new NotFoundException('Klinika topilmadi');
    }

    const { specialtyIds, ...fields } = dto;
    if (fields.stir && fields.stir !== hospital.stir) {
      const dup = await this.hospitalRepo.findOne({ where: { stir: fields.stir } });
      if (dup && dup.id !== id) {
        throw new ConflictException('Ushbu STIR boshqa klinikaga biriktirilgan');
      }
    }

    Object.assign(hospital, fields);
    const updated = await this.hospitalRepo.save(hospital);

    if (specialtyIds !== undefined) {
      await this.hospitalSpecRepo.delete({ hospitalId: id });
      const uniqueIds = Array.from(new Set(specialtyIds));
      if (uniqueIds.length > 0) {
        const specs = await this.specialtyRepo.find({ where: { id: In(uniqueIds) } });
        const links = specs.map((s) =>
          this.hospitalSpecRepo.create({ hospitalId: id, specialtyId: s.id }),
        );
        if (links.length > 0) {
          await this.hospitalSpecRepo.save(links);
        }
      }
    }

    await this.writeAudit({
      actor,
      action: 'SUPER_ADMIN_UPDATE_HOSPITAL',
      resource: 'hospitals',
      resourceId: updated.id,
      hospitalId: updated.id,
      details: {
        hospitalName: updated.name,
        updatedFields: Object.keys(dto),
      },
    });

    return updated;
  }

  // ── 5b. SUPER_ADMIN tomonidan klinikani to'liq o'chirish ───────────────

  async deleteHospital(id: string, actor: AdminActorUser) {
    const hospital = await this.hospitalRepo.findOne({ where: { id } });
    if (!hospital) {
      throw new NotFoundException('Klinika topilmadi');
    }

    const hospitalName = hospital.name;
    const exec = (sql: string, params: any[]) =>
      this.dbContext
        ? this.dbContext.query(sql, params)
        : this.hospitalRepo.query(sql, params);

    // FK RESTRICT va chk_staff_hospital_id cheklovlarini hisobga olib xavfsiz tartibda o'chirish
    // (audit_logs o'chirilmaydi — ON DELETE SET NULL orqali tarix saqlanadi)
    await exec(`DELETE FROM prescription_audit WHERE hospital_id = $1`, [id]);
    await exec(`DELETE FROM prescriptions WHERE hospital_id = $1`, [id]);
    await exec(`DELETE FROM medical_records WHERE hospital_id = $1`, [id]);
    await exec(`DELETE FROM queue_events WHERE hospital_id = $1`, [id]);
    await exec(`DELETE FROM queue_tickets WHERE hospital_id = $1`, [id]);
    await exec(`DELETE FROM queues WHERE hospital_id = $1`, [id]);
    await exec(`DELETE FROM appointments WHERE hospital_id = $1`, [id]);
    await exec(`DELETE FROM doctors WHERE hospital_id = $1`, [id]);
    await exec(
      `DELETE FROM users WHERE hospital_id = $1 AND role IN ('HOSPITAL_ADMIN', 'DOCTOR', 'REGISTRAR')`,
      [id],
    );
    await exec(`DELETE FROM hospitals WHERE id = $1`, [id]);

    await this.writeAudit({
      actor,
      action: 'SUPER_ADMIN_DELETE_HOSPITAL',
      resource: 'hospitals',
      resourceId: id,
      details: { hospitalName },
    });

    return { deleted: true, id, name: hospitalName };
  }

  // ── 6. Yo'nalishlar katalogi CRUD ──────────────────────────────────────

  async listSpecialties() {
    return this.specialtyRepo.find({ order: { nameUz: 'ASC' } });
  }

  async createSpecialty(dto: CreateSpecialtyDto, actor: AdminActorUser) {
    const existing = await this.specialtyRepo
      .createQueryBuilder('s')
      .where('LOWER(s.nameUz) = LOWER(:nameUz)', { nameUz: dto.nameUz.trim() })
      .getOne();
    if (existing) {
      throw new ConflictException('Bu nomdagi yo\'nalish allaqachon mavjud');
    }

    const specialty = this.specialtyRepo.create({
      nameUz: dto.nameUz.trim(),
      nameRu: dto.nameRu.trim(),
      isActive: true,
    });
    const saved = await this.specialtyRepo.save(specialty);

    await this.writeAudit({
      actor,
      action: 'SUPER_ADMIN_CREATE_SPECIALTY',
      resource: 'specialties',
      resourceId: saved.id,
      details: { nameUz: saved.nameUz, nameRu: saved.nameRu },
    });

    return saved;
  }

  async updateSpecialty(id: string, dto: UpdateSpecialtyDto, actor: AdminActorUser) {
    const specialty = await this.specialtyRepo.findOne({ where: { id } });
    if (!specialty) {
      throw new NotFoundException('Yo\'nalish topilmadi');
    }

    if (dto.nameUz !== undefined) specialty.nameUz = dto.nameUz.trim();
    if (dto.nameRu !== undefined) specialty.nameRu = dto.nameRu.trim();
    if (dto.isActive !== undefined) specialty.isActive = dto.isActive;

    const saved = await this.specialtyRepo.save(specialty);

    await this.writeAudit({
      actor,
      action: 'SUPER_ADMIN_UPDATE_SPECIALTY',
      resource: 'specialties',
      resourceId: saved.id,
      details: { nameUz: saved.nameUz, nameRu: saved.nameRu, isActive: saved.isActive },
    });

    return saved;
  }

  async deleteSpecialty(id: string, actor: AdminActorUser) {
    const specialty = await this.specialtyRepo.findOne({ where: { id } });
    if (!specialty) {
      throw new NotFoundException('Yo\'nalish topilmadi');
    }

    const [usedByDoctors, usedByHospitals] = await Promise.all([
      this.doctorRepo.count({ where: { specialtyId: id } }),
      this.hospitalSpecRepo.count({ where: { specialtyId: id } }),
    ]);

    if (usedByDoctors > 0 || usedByHospitals > 0) {
      specialty.isActive = false;
      await this.specialtyRepo.save(specialty);
      await this.writeAudit({
        actor,
        action: 'SUPER_ADMIN_DEACTIVATE_SPECIALTY',
        resource: 'specialties',
        resourceId: id,
        details: { nameUz: specialty.nameUz, reason: 'IN_USE' },
      });
      return { deleted: false, deactivated: true, id };
    }

    await this.specialtyRepo.delete({ id });
    await this.writeAudit({
      actor,
      action: 'SUPER_ADMIN_DELETE_SPECIALTY',
      resource: 'specialties',
      resourceId: id,
      details: { nameUz: specialty.nameUz },
    });
    return { deleted: true, deactivated: false, id };
  }

  // ── 7. Platforma audit loglari ─────────────────────────────────────────

  async getAuditLogs(limit = 100) {
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    return this.auditLogRepo
      .createQueryBuilder('log')
      .leftJoin('log.actor', 'actor')
      .addSelect(['actor.id', 'actor.fullName', 'actor.role'])
      .leftJoin('log.hospital', 'hospital')
      .addSelect(['hospital.id', 'hospital.name'])
      .orderBy('log.createdAt', 'DESC')
      .take(safeLimit)
      .getMany();
  }
}

