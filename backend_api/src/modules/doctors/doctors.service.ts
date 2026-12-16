import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Doctor } from './doctor.entity';
import { Specialty } from './specialty.entity';
import { DoctorScheduleTemplate } from './doctor-schedule-template.entity';
import { DoctorScheduleException, ScheduleExceptionType } from './doctor-schedule-exception.entity';
import { User } from '../users/user.entity';
import { CreateScheduleTemplateDto } from './dto/create-schedule-template.dto';
import { CreateScheduleExceptionDto } from './dto/create-schedule-exception.dto';
import { GetDoctorsQueryDto } from './dto/get-doctors-query.dto';
import { UpdateMyDoctorProfileDto } from './dto/update-my-doctor-profile.dto';
import { DayOfWeek, HospitalStatus, UserRole } from '../../common/enums';
import { DbContextService } from '../../database/db-context.service';

export interface DoctorActorUser {
  id?: string;
  sub?: string;
  role: UserRole;
  hospitalId?: string;
}

/**
 * Sana uchun hafta kunini aniqlash (0=Sunday, 1=Monday, ...)
 */
const DATE_TO_DAYOFWEEK: Record<number, DayOfWeek> = {
  0: DayOfWeek.SUNDAY,
  1: DayOfWeek.MONDAY,
  2: DayOfWeek.TUESDAY,
  3: DayOfWeek.WEDNESDAY,
  4: DayOfWeek.THURSDAY,
  5: DayOfWeek.FRIDAY,
  6: DayOfWeek.SATURDAY,
};

export interface AvailableSlot {
  startTime: string;       // ISO UTC string, masalan: 2026-11-05T04:00:00.000Z
  endTime: string;         // ISO UTC string, masalan: 2026-11-05T04:20:00.000Z
  localStartTime: string;  // Asia/Tashkent: "09:00"
  localEndTime: string;    // Asia/Tashkent: "09:20"
}

@Injectable()
export class DoctorsService {
  constructor(
    @InjectRepository(Doctor)
    private readonly doctorRepoFallback: Repository<Doctor>,
    @InjectRepository(Specialty)
    private readonly specialtyRepoFallback: Repository<Specialty>,
    @InjectRepository(DoctorScheduleTemplate)
    private readonly templateRepoFallback: Repository<DoctorScheduleTemplate>,
    @InjectRepository(DoctorScheduleException)
    private readonly exceptionRepoFallback: Repository<DoctorScheduleException>,
    private readonly dataSource: DataSource,
    @Optional()
    @InjectRepository(User)
    private readonly userRepoFallback?: Repository<User>,
    @Optional()
    private readonly dbContext?: DbContextService,
  ) {}

  private get userRepo(): Repository<User> | undefined {
    if (!this.userRepoFallback) return undefined;
    return this.dbContext ? this.dbContext.getRepository(User, this.userRepoFallback) : this.userRepoFallback;
  }

  private get doctorRepo(): Repository<Doctor> {
    return this.dbContext ? this.dbContext.getRepository(Doctor, this.doctorRepoFallback) : this.doctorRepoFallback;
  }

  private get specialtyRepo(): Repository<Specialty> {
    return this.dbContext ? this.dbContext.getRepository(Specialty, this.specialtyRepoFallback) : this.specialtyRepoFallback;
  }

  private get templateRepo(): Repository<DoctorScheduleTemplate> {
    return this.dbContext ? this.dbContext.getRepository(DoctorScheduleTemplate, this.templateRepoFallback) : this.templateRepoFallback;
  }

  private get exceptionRepo(): Repository<DoctorScheduleException> {
    return this.dbContext ? this.dbContext.getRepository(DoctorScheduleException, this.exceptionRepoFallback) : this.exceptionRepoFallback;
  }

  // ──────────────────────────────────────────────────────────
  // Mutaxassisliklar
  // ──────────────────────────────────────────────────────────

  async getSpecialties(): Promise<Specialty[]> {
    return this.specialtyRepo.find({ order: { nameUz: 'ASC' } });
  }

  // ──────────────────────────────────────────────────────────
  // Shifokorlar (filtr, qidiruv, sahifalash)
  // ──────────────────────────────────────────────────────────

  async findAll(query?: GetDoctorsQueryDto): Promise<{ data: Doctor[]; total: number; page: number; limit: number }> {
    const page = query?.page && query.page > 0 ? Number(query.page) : 1;
    const limit = query?.limit && query.limit > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;

    const qb = this.doctorRepo
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.user', 'u')
      .leftJoinAndSelect('d.specialty', 's')
      .innerJoinAndSelect('d.hospital', 'h')
      .where('d.isActive = true')
      .andWhere('h.status = :activeStatus', { activeStatus: HospitalStatus.ACTIVE });

    if (query?.hospitalId) {
      qb.andWhere('d.hospitalId = :hospitalId', { hospitalId: query.hospitalId });
    }

    if (query?.specialtyId) {
      qb.andWhere('d.specialtyId = :specialtyId', { specialtyId: query.specialtyId });
    }

    if (query?.search) {
      qb.andWhere('(u.fullName ILIKE :search OR s.nameUz ILIKE :search OR s.nameRu ILIKE :search)', {
        search: `%${query.search}%`,
      });
    }

    const [data, total] = await qb
      .orderBy('u.fullName', 'ASC')
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return { data, total, page, limit };
  }

  async findAllForClinicStaff(currentUser: DoctorActorUser, hospitalId?: string): Promise<Doctor[]> {
    const targetHospitalId =
      currentUser.role === UserRole.SUPER_ADMIN
        ? hospitalId
        : currentUser.hospitalId;

    const qb = this.doctorRepo
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.user', 'u')
      .leftJoinAndSelect('d.specialty', 's')
      .where('d.isActive = true');

    if (targetHospitalId) {
      qb.andWhere('d.hospitalId = :hospitalId', { hospitalId: targetHospitalId });
    }

    return qb.orderBy('u.fullName', 'ASC').getMany();
  }

  // ──────────────────────────────────────────────────────────
  // Shifokorning o'z profilini ko'rish va tahrirlash (parolsiz)
  // ──────────────────────────────────────────────────────────

  async getMyProfile(userId: string): Promise<Doctor> {
    const doctor = await this.doctorRepo
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.user', 'u')
      .leftJoinAndSelect('d.specialty', 's')
      .leftJoinAndSelect('d.hospital', 'h')
      .where('d.userId = :userId', { userId })
      .getOne();

    if (!doctor) {
      throw new NotFoundException('Shifokor profili topilmadi');
    }
    return doctor;
  }

  async updateMyProfile(userId: string, dto: UpdateMyDoctorProfileDto): Promise<Doctor> {
    const doctor = await this.getMyProfile(userId);

    if (this.userRepo && (dto.firstName !== undefined || dto.lastName !== undefined)) {
      const nextFirst = dto.firstName !== undefined ? dto.firstName.trim() : (doctor.user?.firstName || '');
      const nextLast = dto.lastName !== undefined ? dto.lastName.trim() : (doctor.user?.lastName || '');
      const nextFull = [nextFirst, nextLast].filter(Boolean).join(' ') || doctor.user.fullName;
      await this.userRepo.update(userId, {
        firstName: nextFirst || undefined,
        lastName: nextLast || undefined,
        fullName: nextFull,
      });
    }

    const docPatch: Partial<Doctor> = {};
    if (dto.roomNumber !== undefined) docPatch.roomNumber = dto.roomNumber.trim();
    if (dto.experienceYears !== undefined) docPatch.experienceYears = dto.experienceYears;
    if (dto.bioUz !== undefined) docPatch.bioUz = dto.bioUz.trim();
    if (dto.bioRu !== undefined) docPatch.bioRu = dto.bioRu.trim();

    if (Object.keys(docPatch).length > 0) {
      await this.doctorRepo.update(doctor.id, docPatch);
    }

    return this.getMyProfile(userId);
  }

  async findOne(id: string, includeNonActiveHospital = false): Promise<Doctor> {
    const qb = this.doctorRepo
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.user', 'u')
      .leftJoinAndSelect('d.specialty', 's')
      .innerJoinAndSelect('d.hospital', 'h')
      .where('d.id = :id', { id })
      .andWhere('d.isActive = true');

    if (!includeNonActiveHospital) {
      qb.andWhere('h.status = :activeStatus', { activeStatus: HospitalStatus.ACTIVE });
    }

    const doctor = await qb.getOne();
    if (!doctor) throw new NotFoundException('Shifokor topilmadi');
    return doctor;
  }

  private async ensureDoctorAccess(doctorId: string, currentUser?: DoctorActorUser): Promise<Doctor> {
    const doctor = await this.findOne(doctorId, true);
    if (currentUser && currentUser.role !== UserRole.SUPER_ADMIN) {
      if (!currentUser.hospitalId || doctor.hospitalId !== currentUser.hospitalId) {
        throw new ForbiddenException('Boshqa klinika shifokorining jadvaliga kirish taqiqlanadi');
      }
    }
    return doctor;
  }

  // ──────────────────────────────────────────────────────────
  // Bo'sh slotlarni hisoblash (Asia/Tashkent + Break + Band vaqtlar)
  // ──────────────────────────────────────────────────────────

  /**
   * Berilgan sana uchun shifokorning bo'sh slotlarini qaytaradi.
   * Tanaffuslar (BREAK), dam olish kunlari (DAY_OFF) va band vaqtlar chiqariladi.
   * Vaqt O'zbekiston (Asia/Tashkent, UTC+5) vaqti bo'yicha hisoblanadi va UTC formatida saqlanadi.
   */
  async getAvailability(doctorId: string, date: string): Promise<AvailableSlot[]> {
    await this.findOne(doctorId);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('Noto\'g\'ri sana formati. YYYY-MM-DD bo\'lishi kerak');
    }

    // 1. Tashkent vaqti bo'yicha hafta kuni
    const targetDate = new Date(`${date}T12:00:00+05:00`);
    if (isNaN(targetDate.getTime())) {
      throw new BadRequestException('Noto\'g\'ri sana');
    }
    const dayOfWeek = DATE_TO_DAYOFWEEK[targetDate.getDay()];

    // 2. Ushbu sana uchun barcha istisnolar (Dam olish, Tanaffus, Maxsus soatlar)
    const exceptions = await this.exceptionRepo.find({
      where: { doctorId, exceptionDate: date },
    });

    if (exceptions.some((e) => e.exceptionType === ScheduleExceptionType.DAY_OFF)) {
      return []; // Dam olish kuni
    }

    // Maxsus ish vaqti bormi?
    const customHours = exceptions.find(
      (e) => e.exceptionType === ScheduleExceptionType.CUSTOM_HOURS && e.startTime && e.endTime,
    );

    // Tanaffuslar (BREAK)
    const breakExceptions = exceptions.filter(
      (e) => e.exceptionType === ScheduleExceptionType.BREAK && e.startTime && e.endTime,
    );

    // 3. Haftalik shablon
    let template: DoctorScheduleTemplate | null = null;

    if (customHours) {
      template = {
        startTime: customHours.startTime!,
        endTime: customHours.endTime!,
        slotDurationMinutes: 20,
      } as DoctorScheduleTemplate;
    } else {
      template = await this.templateRepo.findOne({
        where: { doctorId, dayOfWeek, isActive: true },
      });
    }

    if (!template) return []; // Bu kuni ish kuni emas

    // 4. Asia/Tashkent bo'yicha slotlarni generatsiya qilish
    const allSlots = this.generateSlots(
      date,
      template.startTime,
      template.endTime,
      template.slotDurationMinutes || 20,
    );

    // 5. Tanaffuslarni (BREAK) chiqarib tashlash
    const breakRanges = breakExceptions.map((b) => {
      const bStartStr = b.startTime!.length === 5 ? `${b.startTime}:00` : b.startTime!;
      const bEndStr = b.endTime!.length === 5 ? `${b.endTime}:00` : b.endTime!;
      return {
        start: new Date(`${date}T${bStartStr}+05:00`).getTime(),
        end: new Date(`${date}T${bEndStr}+05:00`).getTime(),
      };
    });

    // 6. Band qilingan qabullarni chiqarib tashlash
    const querySql = `SELECT scheduled_start, scheduled_end
       FROM appointments
       WHERE doctor_id = $1
         AND DATE(scheduled_start AT TIME ZONE 'Asia/Tashkent') = $2::date
         AND status NOT IN ('CANCELLED', 'RESCHEDULED')`;
    const bookedSlots = this.dbContext
      ? await this.dbContext.query<{ scheduled_start: string; scheduled_end: string }[]>(querySql, [doctorId, date])
      : await this.dataSource.query<{ scheduled_start: string; scheduled_end: string }[]>(querySql, [doctorId, date]);

    const bookedRanges = bookedSlots.map((b) => ({
      start: new Date(b.scheduled_start).getTime(),
      end: new Date(b.scheduled_end).getTime(),
    }));

    // Bo'sh slotlar: tanaffusga ham, band qabulga ham tushmaydiganlar
    return allSlots.filter((slot) => {
      const slotStart = new Date(slot.startTime).getTime();
      const slotEnd = new Date(slot.endTime).getTime();

      const overlapsBreak = breakRanges.some(
        (br) => slotStart < br.end && slotEnd > br.start,
      );
      if (overlapsBreak) return false;

      const overlapsBooked = bookedRanges.some(
        (bk) => slotStart < bk.end && slotEnd > bk.start,
      );
      if (overlapsBooked) return false;

      return true;
    });
  }

  // ──────────────────────────────────────────────────────────
  // Jadval CRUD (Admin uchun)
  // ──────────────────────────────────────────────────────────

  async getScheduleTemplates(doctorId: string, currentUser?: DoctorActorUser): Promise<DoctorScheduleTemplate[]> {
    await this.ensureDoctorAccess(doctorId, currentUser);
    return this.templateRepo.find({
      where: { doctorId },
      order: { dayOfWeek: 'ASC' },
    });
  }

  async upsertScheduleTemplate(
    doctorId: string,
    dto: CreateScheduleTemplateDto,
    currentUser?: DoctorActorUser,
  ): Promise<DoctorScheduleTemplate> {
    const doctor = await this.ensureDoctorAccess(doctorId, currentUser);

    const existing = await this.templateRepo.findOne({
      where: { doctorId, dayOfWeek: dto.dayOfWeek },
    });

    if (existing) {
      await this.templateRepo.update(existing.id, {
        startTime: dto.startTime,
        endTime: dto.endTime,
        slotDurationMinutes: dto.slotDurationMinutes ?? existing.slotDurationMinutes,
        isActive: dto.isActive ?? existing.isActive,
      });
      return this.templateRepo.findOneOrFail({ where: { id: existing.id } });
    }

    const template = this.templateRepo.create({
      doctorId,
      hospitalId: doctor.hospitalId,
      ...dto,
    });
    return this.templateRepo.save(template);
  }

  async deleteScheduleTemplate(
    doctorId: string,
    templateId: string,
    currentUser?: DoctorActorUser,
  ): Promise<void> {
    await this.ensureDoctorAccess(doctorId, currentUser);
    const result = await this.templateRepo.delete({ id: templateId, doctorId });
    if (!result.affected) throw new NotFoundException('Jadval shabloni topilmadi');
  }

  async getScheduleExceptions(
    doctorId: string,
    currentUser?: DoctorActorUser,
  ): Promise<DoctorScheduleException[]> {
    await this.ensureDoctorAccess(doctorId, currentUser);
    return this.exceptionRepo.find({
      where: { doctorId },
      order: { exceptionDate: 'ASC' },
    });
  }

  async addScheduleException(
    doctorId: string,
    dto: CreateScheduleExceptionDto,
    currentUser?: DoctorActorUser,
  ): Promise<DoctorScheduleException> {
    const doctor = await this.ensureDoctorAccess(doctorId, currentUser);

    const existing = await this.exceptionRepo.findOne({
      where: {
        doctorId,
        exceptionDate: dto.exceptionDate,
        exceptionType: dto.exceptionType,
      },
    });
    if (existing) {
      throw new ConflictException('Bu sana va turdagi istisno allaqachon mavjud');
    }

    const exc = this.exceptionRepo.create({
      doctorId,
      hospitalId: doctor.hospitalId,
      ...dto,
    });
    return this.exceptionRepo.save(exc);
  }

  async deleteScheduleException(
    doctorId: string,
    exceptionId: string,
    currentUser?: DoctorActorUser,
  ): Promise<void> {
    await this.ensureDoctorAccess(doctorId, currentUser);
    const result = await this.exceptionRepo.delete({ id: exceptionId, doctorId });
    if (!result.affected) throw new NotFoundException('Istisno topilmadi');
  }

  // ──────────────────────────────────────────────────────────
  // Yordamchi: Asia/Tashkent slot generatsiya
  // ──────────────────────────────────────────────────────────

  private generateSlots(
    date: string,
    startTime: string,
    endTime: string,
    durationMinutes: number,
  ): AvailableSlot[] {
    const slots: AvailableSlot[] = [];
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);

    const startMinutes = sh * 60 + sm;
    const endMinutes = eh * 60 + em;

    for (let m = startMinutes; m + durationMinutes <= endMinutes; m += durationMinutes) {
      const curStartH = Math.floor(m / 60).toString().padStart(2, '0');
      const curStartM = (m % 60).toString().padStart(2, '0');
      const curEndTotal = m + durationMinutes;
      const curEndH = Math.floor(curEndTotal / 60).toString().padStart(2, '0');
      const curEndM = (curEndTotal % 60).toString().padStart(2, '0');

      const localStartTime = `${curStartH}:${curStartM}`;
      const localEndTime = `${curEndH}:${curEndM}`;

      const utcStart = new Date(`${date}T${localStartTime}:00+05:00`).toISOString();
      const utcEnd = new Date(`${date}T${localEndTime}:00+05:00`).toISOString();

      slots.push({
        startTime: utcStart,
        endTime: utcEnd,
        localStartTime,
        localEndTime,
      });
    }

    return slots;
  }
}
