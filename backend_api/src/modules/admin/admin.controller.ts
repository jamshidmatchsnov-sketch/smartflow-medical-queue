import {
  Controller, Get, Post, Patch, Delete,
  Param, Body, Query, UseGuards, ParseUUIDPipe, Request, BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery, ApiResponse } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';
import { UpdateHospitalDto } from './dto/update-hospital.dto';
import { NearbyHospitalsQueryDto } from './dto/nearby-hospitals-query.dto';
import { CreateHospitalExceptionDto } from './dto/create-hospital-exception.dto';
import {
  CreateClinicDirectorDto,
  CreateClinicDoctorDto,
  CreateClinicRegistrarDto,
  CreateStaffRecognitionDto,
  UpdateStaffStatusDto,
} from './dto/clinic-staff.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';

@ApiTags('admin')
@Controller()
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  // ── Klinikalar (public read faqat ACTIVE, staff o'z klinikasi) ───

  @Get('hospitals')
  @ApiOperation({ summary: 'Faol klinikalar ro\'yxati (public)' })
  @ApiResponse({ status: 200, description: 'Faol klinikalar ro\'yxati' })
  getActiveHospitals() {
    return this.adminService.getActiveHospitals();
  }

  @Get('hospitals/nearby')
  @ApiOperation({ summary: 'Eng yaqin faol klinikalarni qidirish (Haversine + ochiq/yopiq)' })
  @ApiResponse({ status: 200, description: 'Masofa bo\'yicha saralangan klinikalar ro\'yxati' })
  @ApiResponse({ status: 400, description: 'Noto\'g\'ri koordinatalar yoki parametrlar' })
  getNearbyHospitals(@Query() query: NearbyHospitalsQueryDto) {
    return this.adminService.getNearbyHospitals(query);
  }

  @Get('hospitals/locations')
  @ApiOperation({ summary: 'Geolokatsiya zaxirasi uchun mavjud viloyat/tumanlar ro\'yxati' })
  getAvailableLocations() {
    return this.adminService.getAvailableLocations();
  }

  @Get('hospital')
  @ApiOperation({ summary: 'Klinika ma\'lumotlari (public, ixtiyoriy hospitalId)' })
  @ApiQuery({ name: 'hospitalId', required: false, type: String })
  @ApiResponse({ status: 200, description: 'Klinika ma\'lumotlari' })
  @ApiResponse({ status: 404, description: 'Klinika topilmadi' })
  getHospital(@Query('hospitalId') hospitalId?: string) {
    return this.adminService.getHospital(hospitalId);
  }

  @Get('admin/hospital')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.DIRECTOR, UserRole.DOCTOR, UserRole.REGISTRAR, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xodimning o\'z klinikasi ma\'lumotlari (yo\'nalishlari bilan)' })
  getMyHospital(@Request() req: any, @Query('hospitalId') hospitalId?: string) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId
        : req.user.hospitalId;
    return this.adminService.getHospitalWithSpecialties(targetId);
  }

  @Get('admin/hospital/exceptions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.DIRECTOR, UserRole.DOCTOR, UserRole.REGISTRAR, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinika bayram va istisno kunlari ro\'yxati' })
  async getHospitalExceptions(@Request() req: any, @Query('hospitalId') hospitalId?: string) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.getHospitalExceptions(targetId);
  }

  @Post('admin/hospital/exceptions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinika bayram / istisno kuni qo\'shish' })
  async createHospitalException(
    @Body() dto: CreateHospitalExceptionDto,
    @Request() req: any,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.createHospitalException(targetId, dto, req.user);
  }

  @Delete('admin/hospital/exceptions/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinika istisno kunini o\'chirish' })
  async deleteHospitalException(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: any,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.deleteHospitalException(targetId, id, req.user);
  }

  // ── Klinika xodimlari (D-FAZA) ─────────────────────────────

  @Get('admin/staff')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinika xodimlari ro\'yxati (shifokorlar va registratorlar)' })
  async getClinicStaff(@Request() req: any, @Query('hospitalId') hospitalId?: string) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.getClinicStaff(targetId);
  }

  @Post('admin/staff/doctor')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinikaga yangi shifokor qo\'shish (vaqtinchalik parol bilan)' })
  async createClinicDoctor(
    @Body() dto: CreateClinicDoctorDto,
    @Request() req: any,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.createClinicDoctor(targetId, dto, req.user);
  }

  @Post('admin/staff/registrar')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinikaga yangi registrator qo\'shish (vaqtinchalik parol bilan)' })
  async createClinicRegistrar(
    @Body() dto: CreateClinicRegistrarDto,
    @Request() req: any,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.createClinicRegistrar(targetId, dto, req.user);
  }

  @Post('admin/staff/director')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinikaga yangi Direktor / Monitoring mas\'uli qo\'shish' })
  async createClinicDirector(
    @Body() dto: CreateClinicDirectorDto,
    @Request() req: any,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.createClinicDirector(targetId, dto, req.user);
  }

  @Get('admin/monitoring')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.DIRECTOR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinika monitoringi: bo\'limlar yuklamasi, kadrlar ehtiyoji va shifokorlar reytingi' })
  @ApiQuery({ name: 'days', required: false, type: Number })
  async getClinicMonitoring(
    @Request() req: any,
    @Query('days') days?: string,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.getClinicMonitoring(targetId, days ? Number(days) : 30);
  }

  @Post('admin/monitoring/recognitions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.DIRECTOR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Yaxshi ishlagan shifokor yoki xodimni taqdirlash' })
  async createStaffRecognition(
    @Body() dto: CreateStaffRecognitionDto,
    @Request() req: any,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.createStaffRecognition(targetId, dto, req.user);
  }

  @Get('admin/monitoring/my-recognitions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.DOCTOR, UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.HOSPITAL_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xodimning o\'ziga berilgan taqdirlashlar va tashakkurnomalar ro\'yxati' })
  getMyRecognitions(@Request() req: any) {
    return this.adminService.getMyRecognitions(req.user);
  }

  @Patch('admin/staff/:userId/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinika xodimi holatini o\'zgartirish (ACTIVE / INACTIVE)' })
  async updateClinicStaffStatus(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateStaffStatusDto,
    @Request() req: any,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetId) throw new BadRequestException('Klinika ID aniqlanmadi');
    return this.adminService.updateClinicStaffStatus(targetId, userId, dto.status, req.user);
  }

  @Patch('hospital')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinika ma\'lumotlarini tahrirlash (HOSPITAL_ADMIN / SUPER_ADMIN)' })
  @ApiResponse({ status: 200, description: 'Klinika ma\'lumotlari muvaffaqiyatli yangilandi' })
  @ApiResponse({ status: 403, description: 'Ruxsat yo\'q' })
  async updateHospital(
    @Body() data: UpdateHospitalDto,
    @Request() req: any,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;

    if (!targetId) {
      throw new BadRequestException('Klinika ID aniqlanmadi');
    }
    return this.adminService.updateHospital(targetId, data, req.user);
  }

  // ── Xizmatlar ─────────────────────────────────────────────

  @Get('services')
  @ApiOperation({ summary: 'Xizmatlar ro\'yxati (public, faqat ACTIVE klinikalar)' })
  @ApiQuery({ name: 'hospitalId', required: false, type: String })
  @ApiResponse({ status: 200, description: 'Xizmatlar ro\'yxati' })
  getServices(@Query('hospitalId') hospitalId?: string) {
    return this.adminService.getServices(hospitalId);
  }

  @Get('admin/services')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.DIRECTOR, UserRole.DOCTOR, UserRole.REGISTRAR, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinika xizmatlari (xodimlar uchun)' })
  getStaffServices(@Request() req: any, @Query('hospitalId') hospitalId?: string) {
    return this.adminService.getStaffServices(req.user, hospitalId);
  }

  @Post('services')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Yangi xizmat qo\'shish (HOSPITAL_ADMIN)' })
  @ApiResponse({ status: 201, description: 'Yangi xizmat muvaffaqiyatli qo\'shildi' })
  async createService(
    @Body() dto: CreateServiceDto,
    @Request() req: any,
    @Query('hospitalId') hospitalId?: string,
  ) {
    const targetHospitalId =
      req.user.role === UserRole.SUPER_ADMIN
        ? hospitalId || (await this.adminService.getHospital()).id
        : req.user.hospitalId;
    if (!targetHospitalId) {
      throw new BadRequestException('Klinika ID aniqlanmadi');
    }
    return this.adminService.createService(targetHospitalId, dto);
  }

  @Patch('services/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xizmatni tahrirlash (HOSPITAL_ADMIN)' })
  updateService(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
    @Request() req: any,
  ) {
    return this.adminService.updateService(id, dto, req.user);
  }

  @Delete('services/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xizmatni o\'chirish (soft-delete, HOSPITAL_ADMIN)' })
  deleteService(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    return this.adminService.deleteService(id, req.user);
  }

  // ── Audit log ─────────────────────────────────────────────

  @Get('admin/audit-logs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.DIRECTOR, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Audit log (HOSPITAL_ADMIN o\'z klinikasi / SUPER_ADMIN barchasi)' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getAuditLogs(@Request() req: any, @Query('limit') limit?: number) {
    return this.adminService.getAuditLogs(limit, req.user);
  }
}
