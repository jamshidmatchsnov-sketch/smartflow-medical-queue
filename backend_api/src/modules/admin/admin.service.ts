import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import * as argon2 from 'argon2';
import { Hospital } from './hospital.entity';
import { HospitalSpecialty } from './hospital-specialty.entity';
import { HospitalException } from './hospital-exception.entity';
import { Service } from './service.entity';
import { AuditLog } from './audit-log.entity';
import { User } from '../users/user.entity';
import { Doctor } from '../doctors/doctor.entity';
import { Specialty } from '../doctors/specialty.entity';
import { DoctorScheduleTemplate } from '../doctors/doctor-schedule-template.entity';
import { Appointment } from '../appointments/appointment.entity';
import { Queue } from '../queues/queue.entity';
import { QueueTicket } from '../queues/queue-ticket.entity';
import { StaffRecognition } from './staff-recognition.entity';
import {
  AppointmentStatus,
  DayOfWeek,
  HospitalStatus,
  TicketStatus,
  UserRole,
  UserStatus,
} from '../../common/enums';
import { DbContextService } from '../../database/db-context.service';
import { normalizeUzPhone } from '../../common/utils/phone.util';
import { generateTemporaryPassword } from '../../common/utils/password.util';
import {
  computeHospitalOpenStatus,
  getBoundingBox,
  haversineDistanceKm,
  WeeklyWorkingHours,
} from '../../common/utils/hospital-hours.util';
import { NearbyHospitalsQueryDto } from './dto/nearby-hospitals-query.dto';
import { CreateHospitalExceptionDto } from './dto/create-hospital-exception.dto';
import {
  CreateClinicDirectorDto,
  CreateClinicDoctorDto,
  CreateClinicRegistrarDto,
  CreateStaffRecognitionDto,
} from './dto/clinic-staff.dto';

export class CreateServiceDto {
  nameUz: string;
  nameRu: string;
  durationMinutes?: number;
  price?: number;
}

export interface AdminActorUser {
  id?: string;
  sub?: string;
  role: UserRole;
  hospitalId?: string;
}

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(Hospital)
    private readonly hospitalRepoFallback: Repository<Hospital>,
    @InjectRepository(Service)
    private readonly serviceRepoFallback: Repository<Service>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepoFallback: Repository<AuditLog>,
    @Optional()
    @InjectRepository(HospitalSpecialty)
    private readonly hospitalSpecRepoFallback?: Repository<HospitalSpecialty>,
    @Optional()
    @InjectRepository(HospitalException)
    private readonly hospitalExcRepoFallback?: Repository<HospitalException>,
    @Optional()
    @InjectRepository(User)
    private readonly userRepoFallback?: Repository<User>,
    @Optional()
    @InjectRepository(Doctor)
    private readonly doctorRepoFallback?: Repository<Doctor>,
    @Optional()
    @InjectRepository(Specialty)
    private readonly specialtyRepoFallback?: Repository<Specialty>,
    @Optional()
    @InjectRepository(DoctorScheduleTemplate)
    private readonly templateRepoFallback?: Repository<DoctorScheduleTemplate>,
    @Optional()
    private readonly dbContext?: DbContextService,
    @Optional()
    @InjectRepository(Appointment)
    private readonly appointmentRepoFallback?: Repository<Appointment>,
    @Optional()
    @InjectRepository(Queue)
    private readonly queueRepoFallback?: Repository<Queue>,
    @Optional()
    @InjectRepository(QueueTicket)
    private readonly ticketRepoFallback?: Repository<QueueTicket>,
    @Optional()
    @InjectRepository(StaffRecognition)
    private readonly recognitionRepoFallback?: Repository<StaffRecognition>,
  ) {}

  private get appointmentRepository(): Repository<Appointment> | undefined {
    if (!this.appointmentRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(Appointment, this.appointmentRepoFallback)
      : this.appointmentRepoFallback;
  }

  private get queueRepository(): Repository<Queue> | undefined {
    if (!this.queueRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(Queue, this.queueRepoFallback)
      : this.queueRepoFallback;
  }

  private get ticketRepository(): Repository<QueueTicket> | undefined {
    if (!this.ticketRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(QueueTicket, this.ticketRepoFallback)
      : this.ticketRepoFallback;
  }

  private get recognitionRepository(): Repository<StaffRecognition> | undefined {
    if (!this.recognitionRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(StaffRecognition, this.recognitionRepoFallback)
      : this.recognitionRepoFallback;
  }

  private get userRepository(): Repository<User> | undefined {
    if (!this.userRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(User, this.userRepoFallback)
      : this.userRepoFallback;
  }

  private get doctorRepository(): Repository<Doctor> | undefined {
    if (!this.doctorRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(Doctor, this.doctorRepoFallback)
      : this.doctorRepoFallback;
  }

  private get specialtyRepository(): Repository<Specialty> | undefined {
    if (!this.specialtyRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(Specialty, this.specialtyRepoFallback)
      : this.specialtyRepoFallback;
  }

  private get templateRepository(): Repository<DoctorScheduleTemplate> | undefined {
    if (!this.templateRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(DoctorScheduleTemplate, this.templateRepoFallback)
      : this.templateRepoFallback;
  }

  private get hospitalSpecRepository(): Repository<HospitalSpecialty> | undefined {
    if (!this.hospitalSpecRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(HospitalSpecialty, this.hospitalSpecRepoFallback)
      : this.hospitalSpecRepoFallback;
  }

  private get hospitalExcRepository(): Repository<HospitalException> | undefined {
    if (!this.hospitalExcRepoFallback) return undefined;
    return this.dbContext
      ? this.dbContext.getRepository(HospitalException, this.hospitalExcRepoFallback)
      : this.hospitalExcRepoFallback;
  }

  private get hospitalRepository(): Repository<Hospital> {
    return this.dbContext
      ? this.dbContext.getRepository(Hospital, this.hospitalRepoFallback)
      : this.hospitalRepoFallback;
  }

  private get serviceRepository(): Repository<Service> {
    return this.dbContext
      ? this.dbContext.getRepository(Service, this.serviceRepoFallback)
      : this.serviceRepoFallback;
  }

  private get auditLogRepository(): Repository<AuditLog> {
    return this.dbContext
      ? this.dbContext.getRepository(AuditLog, this.auditLogRepoFallback)
      : this.auditLogRepoFallback;
  }

  // ── Shifoxonalar / Klinikalar ─────────────────────────────

  async getActiveHospitals(): Promise<Hospital[]> {
    return this.hospitalRepository.find({
      where: { status: HospitalStatus.ACTIVE, isActive: true },
      order: { createdAt: 'ASC' },
    });
  }

  /**
   * B-FAZA: Eng yaqin faol klinikalarni qidirish (bounding box + Haversine, Asia/Tashkent ochiq/yopiq)
   * Foydalanuvchi joylashuvi serverga SAQLANMAYDI.
   */
  async getNearbyHospitals(query: NearbyHospitalsQueryDto, nowUtc: Date = new Date()) {
    const lat = Number(query.lat);
    const lng = Number(query.lng);
    const radiusKm = query.radiusKm ? Number(query.radiusKm) : 50;
    const limit = query.limit ? Number(query.limit) : 20;
    const page = query.page ? Number(query.page) : 1;
    const bbox = getBoundingBox(lat, lng, radiusKm);

    const qb = this.hospitalRepository
      .createQueryBuilder('h')
      .where('h.status = :activeStatus', { activeStatus: HospitalStatus.ACTIVE })
      .andWhere('h.isActive = true')
      .andWhere('h.latitude IS NOT NULL')
      .andWhere('h.longitude IS NOT NULL')
      .andWhere('h.latitude BETWEEN :minLat AND :maxLat', {
        minLat: bbox.minLat,
        maxLat: bbox.maxLat,
      })
      .andWhere('h.longitude BETWEEN :minLng AND :maxLng', {
        minLng: bbox.minLng,
        maxLng: bbox.maxLng,
      });

    if (query.specialtyId) {
      qb.andWhere(
        `EXISTS (
          SELECT 1 FROM hospital_specialties hs
          WHERE hs.hospital_id = h.id AND hs.specialty_id = :specialtyId
        )`,
        { specialtyId: query.specialtyId },
      );
    }

    const candidates = await qb.getMany();
    if (candidates.length === 0) {
      return {
        data: [],
        total: 0,
        page,
        limit,
        radiusKm,
      };
    }

    const hospitalIds = candidates.map((h) => h.id);

    // Istisno kunlari, xizmatlar va yo'nalishlarni bitta batch so'rovda yuklaymiz
    const [exceptions, services, hospitalSpecialties] = await Promise.all([
      this.hospitalExcRepository
        ? this.hospitalExcRepository.find({ where: { hospitalId: In(hospitalIds) } })
        : Promise.resolve([] as HospitalException[]),
      this.serviceRepository.find({
        where: { hospitalId: In(hospitalIds), isActive: true },
      }),
      this.hospitalSpecRepository
        ? this.hospitalSpecRepository.find({
            where: { hospitalId: In(hospitalIds) },
            relations: { specialty: true },
          })
        : Promise.resolve([] as HospitalSpecialty[]),
    ]);

    const excByHospital = new Map<string, HospitalException[]>();
    for (const exc of exceptions) {
      const list = excByHospital.get(exc.hospitalId) || [];
      list.push(exc);
      excByHospital.set(exc.hospitalId, list);
    }

    const servicesByHospital = new Map<string, Service[]>();
    for (const svc of services) {
      const list = servicesByHospital.get(svc.hospitalId) || [];
      list.push(svc);
      servicesByHospital.set(svc.hospitalId, list);
    }

    const specsByHospital = new Map<string, Array<{ id: string; nameUz: string; nameRu: string }>>();
    for (const hs of hospitalSpecialties) {
      if (!hs.specialty) continue;
      const list = specsByHospital.get(hs.hospitalId) || [];
      list.push({
        id: hs.specialty.id,
        nameUz: hs.specialty.nameUz,
        nameRu: hs.specialty.nameRu,
      });
      specsByHospital.set(hs.hospitalId, list);
    }

    const enriched = candidates
      .map((h) => {
        const distanceKm = haversineDistanceKm(lat, lng, Number(h.latitude), Number(h.longitude));
        const openStatus = computeHospitalOpenStatus(
          {
            is24Hours: h.is24Hours,
            workingHours: h.workingHours as WeeklyWorkingHours | null | undefined,
          },
          excByHospital.get(h.id) || [],
          nowUtc,
        );
        const hospServices = servicesByHospital.get(h.id) || [];
        const prices = hospServices
          .map((s) => (s.price !== null && s.price !== undefined ? Number(s.price) : null))
          .filter((p): p is number => p !== null && !Number.isNaN(p));

        return {
          id: h.id,
          name: h.name,
          address: h.address || '',
          phone: h.phone || '',
          descriptionUz: h.descriptionUz || null,
          descriptionRu: h.descriptionRu || null,
          region: h.region || null,
          district: h.district || null,
          lat: Number(h.latitude),
          lng: Number(h.longitude),
          distanceKm,
          isOpenNow: openStatus.isOpenNow,
          statusType: openStatus.statusType,
          statusLabel: openStatus.statusLabelUz,
          statusLabelUz: openStatus.statusLabelUz,
          statusLabelRu: openStatus.statusLabelRu,
          closesAt: openStatus.closesAt,
          opensAt: openStatus.opensAt,
          is24Hours: h.is24Hours,
          isVerified: true,
          servicesCount: hospServices.length,
          minPrice: prices.length ? Math.min(...prices) : null,
          maxPrice: prices.length ? Math.max(...prices) : null,
          specialties: specsByHospital.get(h.id) || [],
        };
      })
      .filter((item) => item.distanceKm <= radiusKm)
      .filter((item) => (!query.openNow ? true : item.isOpenNow))
      .sort((a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name));

    const total = enriched.length;
    const offset = (page - 1) * limit;
    const paginated = enriched.slice(offset, offset + limit);

    return {
      data: paginated,
      total,
      page,
      limit,
      radiusKm,
    };
  }

  /**
   * B-FAZA: Geolokatsiya rad etilganda viloyat/tuman bo'yicha zaxira tanlov ro'yxati
   */
  async getAvailableLocations() {
    const hospitals = await this.hospitalRepository.find({
      where: { status: HospitalStatus.ACTIVE, isActive: true },
    });

    const map = new Map<
      string,
      { region: string; district: string; latSum: number; lngSum: number; count: number }
    >();

    for (const h of hospitals) {
      if (h.latitude == null || h.longitude == null) continue;
      const region = h.region || 'O\'zbekiston';
      const district = h.district || region;
      const key = `${region}::${district}`;
      const existing = map.get(key) || {
        region,
        district,
        latSum: 0,
        lngSum: 0,
        count: 0,
      };
      existing.latSum += Number(h.latitude);
      existing.lngSum += Number(h.longitude);
      existing.count += 1;
      map.set(key, existing);
    }

    return Array.from(map.values())
      .map((item) => ({
        region: item.region,
        district: item.district,
        lat: Math.round((item.latSum / item.count) * 10000) / 10000,
        lng: Math.round((item.lngSum / item.count) * 10000) / 10000,
        clinicsCount: item.count,
      }))
      .sort((a, b) => a.region.localeCompare(b.region) || a.district.localeCompare(b.district));
  }

  async getHospital(hospitalId?: string, includeNonActive = false): Promise<Hospital> {
    if (hospitalId) {
      const where = includeNonActive
        ? { id: hospitalId }
        : { id: hospitalId, status: HospitalStatus.ACTIVE, isActive: true };
      const hospital = await this.hospitalRepository.findOne({ where });
      if (!hospital) {
        throw new NotFoundException('Shifoxona ma\'lumotlari topilmadi');
      }
      return hospital;
    }

    const hospital = await this.hospitalRepository.findOne({
      where: { status: HospitalStatus.ACTIVE, isActive: true },
      order: { createdAt: 'ASC' },
    });
    if (!hospital) {
      throw new NotFoundException('Shifoxona ma\'lumotlari topilmadi');
    }
    return hospital;
  }

  async updateHospital(
    id: string,
    data: Partial<Hospital> & { specialtyIds?: string[] },
    currentUser?: AdminActorUser,
  ): Promise<Hospital> {
    if (currentUser && currentUser.role === UserRole.HOSPITAL_ADMIN) {
      if (!currentUser.hospitalId || currentUser.hospitalId !== id) {
        throw new ForbiddenException('Siz faqat o\'z klinikangizni tahrirlay olasiz');
      }
    }
    const existing = await this.hospitalRepository.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Shifoxona topilmadi');
    }
    const { specialtyIds, ...hospitalFields } = data;
    if (Object.keys(hospitalFields).length > 0) {
      await this.hospitalRepository.update(id, hospitalFields);
    }
    if (specialtyIds !== undefined && this.hospitalSpecRepository) {
      await this.hospitalSpecRepository.delete({ hospitalId: id });
      const uniqueIds = Array.from(new Set(specialtyIds));
      if (uniqueIds.length > 0) {
        const links = uniqueIds.map((specialtyId) =>
          this.hospitalSpecRepository!.create({ hospitalId: id, specialtyId }),
        );
        await this.hospitalSpecRepository.save(links);
      }
    }
    return this.hospitalRepository.findOneOrFail({ where: { id } });
  }

  // ── Xizmatlar ──────────────────────────────────────────────

  async getServices(hospitalId?: string): Promise<Service[]> {
    const qb = this.serviceRepository
      .createQueryBuilder('s')
      .innerJoin('s.hospital', 'h')
      .where('s.isActive = true')
      .andWhere('h.status = :activeStatus', { activeStatus: HospitalStatus.ACTIVE });

    if (hospitalId) {
      qb.andWhere('s.hospitalId = :hospitalId', { hospitalId });
    }

    return qb.orderBy('s.nameUz', 'ASC').getMany();
  }

  async getStaffServices(currentUser: AdminActorUser, hospitalId?: string): Promise<Service[]> {
    const targetHospitalId =
      currentUser.role === UserRole.SUPER_ADMIN
        ? hospitalId
        : currentUser.hospitalId;

    const qb = this.serviceRepository
      .createQueryBuilder('s')
      .where('s.isActive = true');

    if (targetHospitalId) {
      qb.andWhere('s.hospitalId = :hospitalId', { hospitalId: targetHospitalId });
    }

    return qb.orderBy('s.nameUz', 'ASC').getMany();
  }

  async createService(hospitalId: string, dto: CreateServiceDto): Promise<Service> {
    const service = this.serviceRepository.create({
      hospitalId,
      nameUz: dto.nameUz,
      nameRu: dto.nameRu,
      durationMinutes: dto.durationMinutes ?? 20,
      price: dto.price,
    });
    return this.serviceRepository.save(service);
  }

  async updateService(
    id: string,
    dto: Partial<CreateServiceDto>,
    currentUser?: AdminActorUser,
  ): Promise<Service> {
    const service = await this.serviceRepository.findOne({ where: { id } });
    if (!service) throw new NotFoundException('Xizmat topilmadi');
    if (
      currentUser &&
      currentUser.role !== UserRole.SUPER_ADMIN &&
      service.hospitalId !== currentUser.hospitalId
    ) {
      throw new ForbiddenException('Boshqa klinika xizmatini tahrirlash taqiqlanadi');
    }
    Object.assign(service, dto);
    return this.serviceRepository.save(service);
  }

  async deleteService(id: string, currentUser?: AdminActorUser): Promise<void> {
    const service = await this.serviceRepository.findOne({ where: { id } });
    if (!service) throw new NotFoundException('Xizmat topilmadi');
    if (
      currentUser &&
      currentUser.role !== UserRole.SUPER_ADMIN &&
      service.hospitalId !== currentUser.hospitalId
    ) {
      throw new ForbiddenException('Boshqa klinika xizmatini o\'chirish taqiqlanadi');
    }
    await this.serviceRepository.update(id, { isActive: false });
  }

  async getHospitalWithSpecialties(hospitalId?: string) {
    const hospital = await this.getHospital(hospitalId, true);
    const links = this.hospitalSpecRepository
      ? await this.hospitalSpecRepository.find({
          where: { hospitalId: hospital.id },
          relations: { specialty: true },
        })
      : [];
    const specialties = links
      .filter((l) => Boolean(l.specialty))
      .map((l) => ({
        id: l.specialty.id,
        nameUz: l.specialty.nameUz,
        nameRu: l.specialty.nameRu,
      }));
    return {
      ...hospital,
      specialties,
      specialtyIds: specialties.map((s) => s.id),
    };
  }

  // ── Klinika bayram / istisno kunlari (D-FAZA) ──────────────────────────

  async getHospitalExceptions(hospitalId: string): Promise<HospitalException[]> {
    if (!this.hospitalExcRepository) return [];
    return this.hospitalExcRepository.find({
      where: { hospitalId },
      order: { exceptionDate: 'ASC' },
    });
  }

  async createHospitalException(
    hospitalId: string,
    dto: CreateHospitalExceptionDto,
    actor?: AdminActorUser,
  ): Promise<HospitalException> {
    if (!this.hospitalExcRepository) {
      throw new BadRequestException('Istisno ombori tayyor emas');
    }
    if (!dto.isClosed && (!dto.openTime || !dto.closeTime)) {
      throw new BadRequestException('Ochiq istisno kuni uchun ochilish va yopilish vaqti kerak');
    }

    const existing = await this.hospitalExcRepository.findOne({
      where: { hospitalId, exceptionDate: dto.exceptionDate },
    });

    let saved: HospitalException;
    if (existing) {
      existing.isClosed = dto.isClosed;
      existing.openTime = dto.isClosed ? undefined : dto.openTime;
      existing.closeTime = dto.isClosed ? undefined : dto.closeTime;
      existing.reason = dto.reason?.trim();
      saved = await this.hospitalExcRepository.save(existing);
    } else {
      const entity = this.hospitalExcRepository.create({
        hospitalId,
        exceptionDate: dto.exceptionDate,
        isClosed: dto.isClosed,
        openTime: dto.isClosed ? undefined : dto.openTime,
        closeTime: dto.isClosed ? undefined : dto.closeTime,
        reason: dto.reason?.trim(),
      });
      saved = await this.hospitalExcRepository.save(entity);
    }

    if (actor) {
      await this.auditLogRepository.save(
        this.auditLogRepository.create({
          actorId: actor.id || actor.sub,
          actorRole: actor.role,
          action: 'HOSPITAL_EXCEPTION_UPSERT',
          resource: 'hospital_exceptions',
          resourceId: saved.id,
          hospitalId,
          details: { exceptionDate: saved.exceptionDate, isClosed: saved.isClosed },
        }),
      );
    }

    return saved;
  }

  async deleteHospitalException(
    hospitalId: string,
    id: string,
    actor?: AdminActorUser,
  ): Promise<{ success: boolean }> {
    if (!this.hospitalExcRepository) return { success: true };
    const existing = await this.hospitalExcRepository.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('Istisno kuni topilmadi');
    if (existing.hospitalId !== hospitalId && actor?.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Boshqa klinika istisnosini o\'chirish taqiqlanadi');
    }
    await this.hospitalExcRepository.delete({ id: existing.id });
    return { success: true };
  }

  // ── Klinika xodimlari boshqaruvi (D-FAZA: Shifokor / Registrator) ──────

  async getClinicStaff(hospitalId: string) {
    if (!this.userRepository) return [];
    const users = await this.userRepository.find({
      where: {
        hospitalId,
        role: In([
          UserRole.HOSPITAL_ADMIN,
          UserRole.DIRECTOR,
          UserRole.DOCTOR,
          UserRole.REGISTRAR,
        ]),
      },
      order: { createdAt: 'DESC' },
    });

    const doctors = this.doctorRepository
      ? await this.doctorRepository.find({
          where: { hospitalId },
          relations: { specialty: true },
        })
      : [];
    const docByUserId = new Map(doctors.map((d) => [d.userId, d]));

    return users.map((u) => {
      const doc = docByUserId.get(u.id);
      return {
        id: u.id,
        phone: u.phone,
        login: u.login,
        fullName: u.fullName,
        firstName: u.firstName,
        lastName: u.lastName,
        avatarUrl: u.avatarUrl || null,
        role: u.role,
        status: u.status,
        mustChangePassword: u.mustChangePassword,
        doctor: doc
          ? {
              id: doc.id,
              roomNumber: doc.roomNumber,
              experienceYears: doc.experienceYears,
              specialty: doc.specialty
                ? {
                    id: doc.specialty.id,
                    nameUz: doc.specialty.nameUz,
                    nameRu: doc.specialty.nameRu,
                  }
                : undefined,
            }
          : null,
      };
    });
  }

  private async ensurePhoneAvailablePlatformWide(phone: string) {
    if (this.dbContext) {
      const rows = await this.dbContext.query<any[]>(
        `SELECT id FROM auth_find_user_by_phone($1)`,
        [phone],
      );
      if (rows.length > 0) {
        throw new ConflictException('Ushbu telefon raqami tizimda allaqachon ro\'yxatdan o\'tgan');
      }
    } else if (this.userRepository) {
      const existing = await this.userRepository.findOne({ where: { phone } });
      if (existing) {
        throw new ConflictException('Ushbu telefon raqami tizimda allaqachon ro\'yxatdan o\'tgan');
      }
    }
  }

  async createClinicDoctor(
    hospitalId: string,
    dto: CreateClinicDoctorDto,
    actor: AdminActorUser,
  ) {
    if (!this.userRepository || !this.doctorRepository || !this.specialtyRepository) {
      throw new BadRequestException('Xodimlar servisi tayyor emas');
    }

    const phone = normalizeUzPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException('Telefon raqami noto\'g\'ri formatda (+998XXXXXXXXX)');
    }

    await this.ensurePhoneAvailablePlatformWide(phone);

    const specialty = await this.specialtyRepository.findOne({
      where: { id: dto.specialtyId, isActive: true },
    });
    if (!specialty) {
      throw new NotFoundException('Tanlangan yo\'nalish topilmadi');
    }

    const hasCustomPassword = Boolean(dto.password && dto.password.trim().length >= 8);
    const rawPassword = hasCustomPassword
      ? dto.password!.trim()
      : generateTemporaryPassword(12);
    const passwordHash = await argon2.hash(rawPassword, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16,
      timeCost: 3,
    });

    const trimmedLogin = dto.login?.trim() || undefined;
    if (trimmedLogin && this.dbContext) {
      const loginRows = await this.dbContext.query<{ auth_check_login_exists: boolean }[]>(
        `SELECT auth_check_login_exists($1)`,
        [trimmedLogin],
      );
      if (loginRows[0]?.auth_check_login_exists) {
        throw new ConflictException('Ushbu login tizimda allaqachon band');
      }
    }

    const firstName = dto.firstName.trim();
    const lastName = dto.lastName.trim();
    const savedUser = await this.userRepository.save(
      this.userRepository.create({
        phone,
        login: trimmedLogin,
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`,
        passwordHash,
        role: UserRole.DOCTOR,
        status: UserStatus.ACTIVE,
        hospitalId,
        mustChangePassword: !hasCustomPassword,
      }),
    );
    delete savedUser.passwordHash;

    const savedDoctor = await this.doctorRepository.save(
      this.doctorRepository.create({
        userId: savedUser.id,
        hospitalId,
        specialtyId: specialty.id,
        roomNumber: dto.roomNumber?.trim(),
        experienceYears: dto.experienceYears ?? 0,
        bioUz: dto.bioUz?.trim(),
        bioRu: dto.bioRu?.trim(),
        isActive: true,
      }),
    );

    // Klinika yo'nalishiga avtomatik ulash (agar ulanmagan bo'lsa)
    if (this.hospitalSpecRepository) {
      const linkExists = await this.hospitalSpecRepository.findOne({
        where: { hospitalId, specialtyId: specialty.id },
      });
      if (!linkExists) {
        await this.hospitalSpecRepository.save(
          this.hospitalSpecRepository.create({ hospitalId, specialtyId: specialty.id }),
        );
      }
    }

    // Dastlabki haftalik jadval shabloni yaratish
    if (this.templateRepository) {
      const days =
        dto.workDays && dto.workDays.length > 0
          ? Array.from(new Set(dto.workDays))
          : [
              DayOfWeek.MONDAY,
              DayOfWeek.TUESDAY,
              DayOfWeek.WEDNESDAY,
              DayOfWeek.THURSDAY,
              DayOfWeek.FRIDAY,
            ];
      const templates = days.map((dayOfWeek) =>
        this.templateRepository!.create({
          doctorId: savedDoctor.id,
          hospitalId,
          dayOfWeek,
          startTime: dto.startTime || '09:00',
          endTime: dto.endTime || '17:00',
          slotDurationMinutes: dto.slotDurationMinutes || 20,
          isActive: true,
        }),
      );
      await this.templateRepository.save(templates);
    }

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        actorId: actor.id || actor.sub,
        actorRole: actor.role,
        action: 'CLINIC_CREATE_DOCTOR',
        resource: 'doctors',
        resourceId: savedDoctor.id,
        hospitalId,
        details: { doctorUserId: savedUser.id, specialtyId: specialty.id },
      }),
    );

    return {
      user: {
        id: savedUser.id,
        phone: savedUser.phone,
        login: savedUser.login,
        fullName: savedUser.fullName,
        firstName: savedUser.firstName,
        lastName: savedUser.lastName,
        role: savedUser.role,
        status: savedUser.status,
        hospitalId: savedUser.hospitalId,
        mustChangePassword: savedUser.mustChangePassword,
      },
      doctor: savedDoctor,
      temporaryPassword: rawPassword,
    };
  }

  async createClinicRegistrar(
    hospitalId: string,
    dto: CreateClinicRegistrarDto,
    actor: AdminActorUser,
  ) {
    if (!this.userRepository) {
      throw new BadRequestException('Xodimlar servisi tayyor emas');
    }

    const phone = normalizeUzPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException('Telefon raqami noto\'g\'ri formatda (+998XXXXXXXXX)');
    }

    await this.ensurePhoneAvailablePlatformWide(phone);

    const hasCustomPassword = Boolean(dto.password && dto.password.trim().length >= 8);
    const rawPassword = hasCustomPassword
      ? dto.password!.trim()
      : generateTemporaryPassword(12);
    const passwordHash = await argon2.hash(rawPassword, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16,
      timeCost: 3,
    });

    const firstName = dto.firstName.trim();
    const lastName = dto.lastName.trim();
    const savedUser = await this.userRepository.save(
      this.userRepository.create({
        phone,
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`,
        passwordHash,
        role: UserRole.REGISTRAR,
        status: UserStatus.ACTIVE,
        hospitalId,
        mustChangePassword: !hasCustomPassword,
      }),
    );
    delete savedUser.passwordHash;

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        actorId: actor.id || actor.sub,
        actorRole: actor.role,
        action: 'CLINIC_CREATE_REGISTRAR',
        resource: 'users',
        resourceId: savedUser.id,
        hospitalId,
        details: { registrarUserId: savedUser.id },
      }),
    );

    return {
      user: {
        id: savedUser.id,
        phone: savedUser.phone,
        fullName: savedUser.fullName,
        firstName: savedUser.firstName,
        lastName: savedUser.lastName,
        role: savedUser.role,
        status: savedUser.status,
        hospitalId: savedUser.hospitalId,
        mustChangePassword: savedUser.mustChangePassword,
      },
      temporaryPassword: rawPassword,
    };
  }

  async updateClinicStaffStatus(
    hospitalId: string,
    userId: string,
    status: UserStatus,
    actor: AdminActorUser,
  ) {
    if (!this.userRepository) {
      throw new BadRequestException('Xodimlar servisi tayyor emas');
    }
    const staff = await this.userRepository.findOne({ where: { id: userId } });
    if (!staff) {
      throw new NotFoundException('Xodim topilmadi');
    }
    if (staff.hospitalId !== hospitalId && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Boshqa klinika xodimini tahrirlash taqiqlanadi');
    }
    if (
      staff.role !== UserRole.DOCTOR &&
      staff.role !== UserRole.REGISTRAR &&
      staff.role !== UserRole.DIRECTOR
    ) {
      throw new BadRequestException(
        'Faqat shifokor, registrator yoki monitoring xodimi holatini o\'zgartirish mumkin',
      );
    }

    await this.userRepository.update(staff.id, { status });
    if (staff.role === UserRole.DOCTOR && this.doctorRepository) {
      await this.doctorRepository.update(
        { userId: staff.id },
        { isActive: status === UserStatus.ACTIVE },
      );
    }

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        actorId: actor.id || actor.sub,
        actorRole: actor.role,
        action: 'CLINIC_UPDATE_STAFF_STATUS',
        resource: 'users',
        resourceId: staff.id,
        hospitalId,
        details: { status },
      }),
    );

    return this.userRepository.findOneOrFail({ where: { id: staff.id } });
  }

  // ── Audit log ──────────────────────────────────────────────

  async getAuditLogs(limit = 50, currentUser?: AdminActorUser): Promise<AuditLog[]> {
    if (currentUser && currentUser.role !== UserRole.SUPER_ADMIN) {
      if (!currentUser.hospitalId) return [];
      return this.auditLogRepository.find({
        where: { hospitalId: currentUser.hospitalId },
        order: { createdAt: 'DESC' },
        take: limit,
      });
    }
    return this.auditLogRepository.find({
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  // ── Direktor / Monitoring hisobini yaratish, Analitika va Xodimlarni taqdirlash ──

  async createClinicDirector(
    hospitalId: string,
    dto: CreateClinicDirectorDto,
    actor: AdminActorUser,
  ) {
    if (!this.userRepository) {
      throw new BadRequestException('Xodimlar servisi tayyor emas');
    }

    const phone = normalizeUzPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException('Telefon raqami noto\'g\'ri formatda (+998XXXXXXXXX)');
    }

    await this.ensurePhoneAvailablePlatformWide(phone);

    const trimmedLogin = dto.login?.trim() || undefined;
    if (trimmedLogin && this.dbContext) {
      const loginRows = await this.dbContext.query<{ auth_check_login_exists: boolean }[]>(
        `SELECT auth_check_login_exists($1)`,
        [trimmedLogin],
      );
      if (loginRows[0]?.auth_check_login_exists) {
        throw new ConflictException('Ushbu login tizimda allaqachon band');
      }
    }

    const hasCustomPassword = Boolean(dto.password && dto.password.trim().length >= 8);
    const rawPassword = hasCustomPassword
      ? dto.password!.trim()
      : generateTemporaryPassword(12);
    const passwordHash = await argon2.hash(rawPassword, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16,
      timeCost: 3,
    });

    const firstName = dto.firstName.trim();
    const lastName = dto.lastName.trim();
    const savedUser = await this.userRepository.save(
      this.userRepository.create({
        phone,
        login: trimmedLogin,
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`,
        passwordHash,
        role: UserRole.DIRECTOR,
        status: UserStatus.ACTIVE,
        hospitalId,
        mustChangePassword: !hasCustomPassword,
      }),
    );
    delete savedUser.passwordHash;

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        actorId: actor.id || actor.sub,
        actorRole: actor.role,
        action: 'CLINIC_CREATE_DIRECTOR',
        resource: 'users',
        resourceId: savedUser.id,
        hospitalId,
        details: { directorUserId: savedUser.id },
      }),
    );

    return {
      user: {
        id: savedUser.id,
        phone: savedUser.phone,
        login: savedUser.login,
        fullName: savedUser.fullName,
        firstName: savedUser.firstName,
        lastName: savedUser.lastName,
        role: savedUser.role,
        status: savedUser.status,
        hospitalId: savedUser.hospitalId,
        mustChangePassword: savedUser.mustChangePassword,
      },
      temporaryPassword: rawPassword,
    };
  }

  async getClinicMonitoring(hospitalId: string, days = 30) {
    const safeDays = Number.isFinite(days) && days > 0 ? Math.min(days, 365) : 30;
    const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const [hospital, staffUsers, doctors, hospitalSpecs, allAppts, todayQueues, recognitions] =
      await Promise.all([
        this.getHospital(hospitalId, true),
        this.userRepository
          ? this.userRepository.find({
              where: {
                hospitalId,
                role: In([
                  UserRole.HOSPITAL_ADMIN,
                  UserRole.DIRECTOR,
                  UserRole.DOCTOR,
                  UserRole.REGISTRAR,
                ]),
              },
            })
          : Promise.resolve([]),
        this.doctorRepository
          ? this.doctorRepository.find({
              where: { hospitalId },
              relations: { user: true, specialty: true },
            })
          : Promise.resolve([]),
        this.hospitalSpecRepository
          ? this.hospitalSpecRepository.find({
              where: { hospitalId },
              relations: { specialty: true },
            })
          : Promise.resolve([]),
        this.appointmentRepository
          ? this.appointmentRepository
              .createQueryBuilder('a')
              .leftJoinAndSelect('a.doctor', 'd')
              .leftJoinAndSelect('d.specialty', 's')
              .leftJoinAndSelect('a.service', 'srv')
              .where('a.hospitalId = :hospitalId', { hospitalId })
              .andWhere('COALESCE(a.scheduledStart, a.createdAt) >= :since', { since })
              .getMany()
          : Promise.resolve([]),
        this.queueRepository
          ? this.queueRepository.find({
              where: { hospitalId, serviceDate: todayStr },
            })
          : Promise.resolve([]),
        this.recognitionRepository
          ? this.recognitionRepository.find({
              where: { hospitalId },
              relations: { staffUser: true, createdBy: true },
              order: { createdAt: 'DESC' },
              take: 30,
            })
          : Promise.resolve([]),
      ]);

    const todayQueueIds = todayQueues.map((q) => q.id);
    const todayTickets =
      this.ticketRepository && todayQueueIds.length > 0
        ? await this.ticketRepository.find({
            where: { queueId: In(todayQueueIds) },
            relations: { queue: true },
          })
        : [];

    // Wait time estimation from historical queue tickets in period
    const periodTickets = this.ticketRepository
      ? await this.ticketRepository
          .createQueryBuilder('t')
          .where('t.hospitalId = :hospitalId', { hospitalId })
          .andWhere('t.createdAt >= :since', { since })
          .getMany()
      : [];

    let waitMinutesSum = 0;
    let waitSamples = 0;
    for (const tk of periodTickets) {
      if (tk.calledAt && tk.createdAt) {
        const diffMin = Math.max(
          1,
          Math.round((new Date(tk.calledAt).getTime() - new Date(tk.createdAt).getTime()) / 60000),
        );
        if (diffMin <= 240) {
          waitMinutesSum += diffMin;
          waitSamples++;
        }
      }
    }
    const avgWaitMinutes = waitSamples > 0 ? Math.round(waitMinutesSum / waitSamples) : 12;

    const totalAppointments = allAppts.length;
    const completedCount = allAppts.filter((a) => a.status === AppointmentStatus.COMPLETED).length;
    const cancelledOrSkippedCount = allAppts.filter((a) =>
      [AppointmentStatus.CANCELLED, AppointmentStatus.SKIPPED].includes(a.status),
    ).length;
    const waitingNowCount = todayTickets.filter((t) =>
      [TicketStatus.WAITING, TicketStatus.CALLED, TicketStatus.IN_PROGRESS].includes(t.status),
    ).length;

    let totalRevenue = 0;
    let cashRevenue = 0;
    let cardRevenue = 0;
    let paidCount = 0;
    for (const a of allAppts) {
      if (a.paymentStatus === 'PAID' && a.paymentAmount != null) {
        const amt = Number(a.paymentAmount) || 0;
        totalRevenue += amt;
        paidCount++;
        if (a.paymentMethod === 'CASH') cashRevenue += amt;
        else if (a.paymentMethod === 'CARD') cardRevenue += amt;
      }
    }

    const completionRate =
      totalAppointments > 0 ? Math.round((completedCount / totalAppointments) * 100) : 0;

    // ── Bo'limlar (yo'nalishlar) yuklamasi va kadrlarga ehtiyoj ──
    const specMap = new Map<
      string,
      {
        specialtyId: string;
        nameUz: string;
        nameRu: string;
        activeDoctorsCount: number;
        patientsCount: number;
        completedCount: number;
        waitingNowCount: number;
      }
    >();

    for (const hs of hospitalSpecs) {
      if (!hs.specialty) continue;
      specMap.set(hs.specialty.id, {
        specialtyId: hs.specialty.id,
        nameUz: hs.specialty.nameUz,
        nameRu: hs.specialty.nameRu,
        activeDoctorsCount: 0,
        patientsCount: 0,
        completedCount: 0,
        waitingNowCount: 0,
      });
    }

    const docById = new Map(doctors.map((d) => [d.id, d]));
    for (const d of doctors) {
      if (!d.specialty) continue;
      const entry = specMap.get(d.specialty.id) || {
        specialtyId: d.specialty.id,
        nameUz: d.specialty.nameUz,
        nameRu: d.specialty.nameRu,
        activeDoctorsCount: 0,
        patientsCount: 0,
        completedCount: 0,
        waitingNowCount: 0,
      };
      if (d.isActive && d.user?.status !== UserStatus.INACTIVE) {
        entry.activeDoctorsCount += 1;
      }
      specMap.set(d.specialty.id, entry);
    }

    for (const a of allAppts) {
      const doc = docById.get(a.doctorId) || a.doctor;
      const spec = doc?.specialty;
      if (!spec) continue;
      const entry = specMap.get(spec.id) || {
        specialtyId: spec.id,
        nameUz: spec.nameUz,
        nameRu: spec.nameRu,
        activeDoctorsCount: 0,
        patientsCount: 0,
        completedCount: 0,
        waitingNowCount: 0,
      };
      entry.patientsCount += 1;
      if (a.status === AppointmentStatus.COMPLETED) {
        entry.completedCount += 1;
      }
      specMap.set(spec.id, entry);
    }

    const queueIdToDoctorId = new Map(todayQueues.map((q) => [q.id, q.doctorId]));
    const waitingByDoctor = new Map<string, number>();
    for (const tk of todayTickets) {
      if ([TicketStatus.WAITING, TicketStatus.CALLED, TicketStatus.IN_PROGRESS].includes(tk.status)) {
        const dId = queueIdToDoctorId.get(tk.queueId);
        if (!dId) continue;
        waitingByDoctor.set(dId, (waitingByDoctor.get(dId) || 0) + 1);
        const doc = docById.get(dId);
        if (doc?.specialty && specMap.has(doc.specialty.id)) {
          specMap.get(doc.specialty.id)!.waitingNowCount += 1;
        }
      }
    }

    const departments = Array.from(specMap.values())
      .map((dep) => {
        const sharePercent =
          totalAppointments > 0 ? Math.round((dep.patientsCount / totalAppointments) * 100) : 0;
        const patientsPerDoctor =
          dep.activeDoctorsCount > 0
            ? Math.round((dep.patientsCount / dep.activeDoctorsCount) * 10) / 10
            : dep.patientsCount;
        const dailyPerDoctor = patientsPerDoctor / Math.max(1, Math.min(safeDays, 7));

        let recommendationLevel: 'CRITICAL' | 'WARNING' | 'OPTIMAL' = 'OPTIMAL';
        let needsMoreDoctors = false;
        let recommendationUz = 'Shifokorlar soni yetarli, yuklama me\'yorda';
        let recommendationRu = 'Врачей достаточно, нагрузка в норме';

        if (dep.activeDoctorsCount === 0) {
          recommendationLevel = 'CRITICAL';
          needsMoreDoctors = true;
          recommendationUz = 'Bo\'limda faol shifokor yo\'q — zudlik bilan shifokor biriktirish kerak';
          recommendationRu = 'В отделении нет активных врачей — требуется назначить врача';
        } else if (
          dep.waitingNowCount >= Math.max(4, dep.activeDoctorsCount * 4) ||
          dailyPerDoctor >= 10 ||
          (dep.activeDoctorsCount === 1 && dep.patientsCount >= 5 && sharePercent >= 40)
        ) {
          recommendationLevel = dep.waitingNowCount >= 6 || dailyPerDoctor >= 15 ? 'CRITICAL' : 'WARNING';
          needsMoreDoctors = true;
          recommendationUz = `Oqim yuqori (${sharePercent}% ulush, 1 shifokorga ${patientsPerDoctor} murojaat) — qo'shimcha shifokor jalb qilish tavsiya etiladi`;
          recommendationRu = `Высокий поток (${sharePercent}% обращений, ${patientsPerDoctor} на 1 врача) — рекомендуется добавить врача`;
        }

        return {
          ...dep,
          sharePercent,
          patientsPerDoctor,
          needsMoreDoctors,
          recommendationLevel,
          recommendationUz,
          recommendationRu,
        };
      })
      .sort((a, b) => b.patientsCount - a.patientsCount || b.waitingNowCount - a.waitingNowCount);

    // ── Shifokorlar samaradorligi va taqdirlash reytingi ──
    const recCountByUser = new Map<string, number>();
    if (this.recognitionRepository) {
      const allRecs = await this.recognitionRepository.find({ where: { hospitalId } });
      for (const r of allRecs) {
        recCountByUser.set(r.staffUserId, (recCountByUser.get(r.staffUserId) || 0) + 1);
      }
    }

    const doctorPerformance = doctors
      .map((doc) => {
        const docAppts = allAppts.filter((a) => a.doctorId === doc.id);
        const docTotal = docAppts.length;
        const docCompleted = docAppts.filter((a) => a.status === AppointmentStatus.COMPLETED).length;
        const docSkippedOrCancelled = docAppts.filter((a) =>
          [AppointmentStatus.CANCELLED, AppointmentStatus.SKIPPED].includes(a.status),
        ).length;
        const docRate = docTotal > 0 ? Math.round((docCompleted / docTotal) * 100) : 0;
        const docRevenue = docAppts.reduce(
          (sum, a) => sum + (a.paymentStatus === 'PAID' ? Number(a.paymentAmount || 0) : 0),
          0,
        );
        const docWaiting = waitingByDoctor.get(doc.id) || 0;
        const recognitionsCount = recCountByUser.get(doc.userId) || 0;
        const efficiencyScore = Math.max(
          0,
          Math.round(docCompleted * 10 + docRate * 0.3 + docTotal * 2 - docSkippedOrCancelled * 2),
        );

        return {
          doctorId: doc.id,
          userId: doc.userId,
          fullName: doc.user?.fullName || 'Shifokor',
          avatarUrl: doc.user?.avatarUrl || null,
          phone: doc.user?.phone || '',
          roomNumber: doc.roomNumber || '—',
          isActive: doc.isActive && doc.user?.status !== UserStatus.INACTIVE,
          specialtyNameUz: doc.specialty?.nameUz || '—',
          specialtyNameRu: doc.specialty?.nameRu || '—',
          totalVisits: docTotal,
          completedCount: docCompleted,
          waitingNowCount: docWaiting,
          skippedOrCancelledCount: docSkippedOrCancelled,
          completionRate: docRate,
          revenueGenerated: docRevenue,
          recognitionsCount,
          efficiencyScore,
        };
      })
      .sort(
        (a, b) =>
          b.efficiencyScore - a.efficiencyScore ||
          b.completedCount - a.completedCount ||
          b.totalVisits - a.totalVisits,
      )
      .map((item, idx) => ({ ...item, rank: idx + 1 }));

    return {
      hospital: {
        id: hospital.id,
        name: hospital.name,
        address: hospital.address,
        status: hospital.status,
      },
      summary: {
        periodDays: safeDays,
        totalAppointments,
        completedCount,
        completionRate,
        waitingNowCount,
        cancelledOrSkippedCount,
        avgWaitMinutes,
        totalRevenue,
        cashRevenue,
        cardRevenue,
        paidCount,
        activeDoctorsCount: doctors.filter(
          (d) => d.isActive && d.user?.status !== UserStatus.INACTIVE,
        ).length,
        totalStaffCount: staffUsers.filter((u) => u.status === UserStatus.ACTIVE).length,
        departmentsNeedingDoctors: departments.filter((d) => d.needsMoreDoctors).length,
      },
      departments,
      doctorPerformance,
      recognitions: recognitions.map((r) => ({
        id: r.id,
        staffUserId: r.staffUserId,
        staffFullName: r.staffUser?.fullName || 'Xodim',
        staffRole: r.staffUser?.role || 'DOCTOR',
        createdByFullName: r.createdBy?.fullName || 'Rahbariyat',
        badgeType: r.badgeType,
        title: r.title,
        note: r.note || null,
        createdAt: r.createdAt,
      })),
    };
  }

  async createStaffRecognition(
    hospitalId: string,
    dto: CreateStaffRecognitionDto,
    actor: AdminActorUser,
  ) {
    if (!this.recognitionRepository || !this.userRepository) {
      throw new BadRequestException('Taqdirlash servisi tayyor emas');
    }

    const staffUser = await this.userRepository.findOne({
      where: { id: dto.staffUserId },
    });
    if (!staffUser || staffUser.hospitalId !== hospitalId) {
      throw new NotFoundException('Ushbu klinikada bunday xodim topilmadi');
    }

    const actorId = actor.id || actor.sub;
    if (!actorId) {
      throw new ForbiddenException('Foydalanuvchi aniqlanmadi');
    }

    const saved = await this.recognitionRepository.save(
      this.recognitionRepository.create({
        hospitalId,
        staffUserId: staffUser.id,
        createdById: actorId,
        badgeType: dto.badgeType,
        title: dto.title.trim(),
        note: dto.note?.trim() || undefined,
      }),
    );

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        actorId,
        actorRole: actor.role,
        action: 'STAFF_RECOGNITION_CREATED',
        resource: 'staff_recognitions',
        resourceId: saved.id,
        hospitalId,
        details: {
          staffUserId: staffUser.id,
          staffFullName: staffUser.fullName,
          badgeType: saved.badgeType,
          title: saved.title,
        },
      }),
    );

    return {
      id: saved.id,
      hospitalId: saved.hospitalId,
      staffUserId: saved.staffUserId,
      staffFullName: staffUser.fullName,
      staffRole: staffUser.role,
      badgeType: saved.badgeType,
      title: saved.title,
      note: saved.note || null,
      createdAt: saved.createdAt,
    };
  }

  async getMyRecognitions(actor: AdminActorUser) {
    if (!this.recognitionRepository) return [];
    const userId = actor.id || actor.sub;
    if (!userId) return [];

    const list = await this.recognitionRepository.find({
      where: { staffUserId: userId },
      relations: { createdBy: true },
      order: { createdAt: 'DESC' },
      take: 20,
    });

    return list.map((r) => ({
      id: r.id,
      badgeType: r.badgeType,
      title: r.title,
      note: r.note || null,
      createdByFullName: r.createdBy?.fullName || 'Rahbariyat',
      createdAt: r.createdAt,
    }));
  }
}
