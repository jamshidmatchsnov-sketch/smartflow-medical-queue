import {
  Controller, Get, Post, Patch, Delete,
  Param, Query, Body,
  UseGuards, ParseUUIDPipe, Request,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth,
  ApiParam, ApiQuery, ApiResponse,
} from '@nestjs/swagger';
import { DoctorsService } from './doctors.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';
import { CreateScheduleTemplateDto } from './dto/create-schedule-template.dto';
import { CreateScheduleExceptionDto } from './dto/create-schedule-exception.dto';
import { GetDoctorsQueryDto } from './dto/get-doctors-query.dto';
import { UpdateMyDoctorProfileDto } from './dto/update-my-doctor-profile.dto';

@ApiTags('doctors')
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

  // ── Public ──────────────────────────────────────────────

  @Get('specialties')
  @ApiOperation({ summary: 'Mutaxassisliklar ro\'yxati (public)' })
  @ApiResponse({ status: 200, description: 'Mutaxassisliklar ro\'yxati' })
  getSpecialties() {
    return this.doctorsService.getSpecialties();
  }

  @Get('clinic/list')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Klinika xodimi uchun o\'z klinikasi shifokorlari ro\'yxati' })
  getClinicDoctors(@Request() req: any, @Query('hospitalId') hospitalId?: string) {
    return this.doctorsService.findAllForClinicStaff(req.user, hospitalId);
  }

  @Get('me/profile')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.DOCTOR)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Shifokorning o\'z profilini ko\'rish' })
  getMyProfile(@Request() req: any) {
    return this.doctorsService.getMyProfile(req.user.id || req.user.sub);
  }

  @Patch('me/profile')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.DOCTOR)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Shifokorning o\'z profilini tahrirlash (parol bundan mustasno)' })
  updateMyProfile(@Request() req: any, @Body() dto: UpdateMyDoctorProfileDto) {
    return this.doctorsService.updateMyProfile(req.user.id || req.user.sub, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Shifokorlar ro\'yxati (public, faqat ACTIVE klinikalar)' })
  @ApiResponse({ status: 200, description: 'Shifokorlar sahifalangan ro\'yxati' })
  @ApiResponse({ status: 400, description: 'Noto\'g\'ri so\'rov parametrlari' })
  findAll(@Query() query: GetDoctorsQueryDto) {
    return this.doctorsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Shifokor ma\'lumotlari (public)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Shifokor ma\'lumotlari' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.doctorsService.findOne(id);
  }

  @Get(':id/availability')
  @ApiOperation({ summary: 'Shifokorning bo\'sh slotlari (public, Asia/Tashkent vaqtida hisoblanadi)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiQuery({ name: 'date', required: true, description: 'Sana (YYYY-MM-DD)', example: '2026-11-05' })
  getAvailability(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('date') date: string,
  ) {
    return this.doctorsService.getAvailability(id, date);
  }

  // ── Jadval (faqat HOSPITAL_ADMIN / REGISTRAR / SUPER_ADMIN) ───

  @Get(':id/schedule/templates')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.REGISTRAR, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Shifokor haftalik jadval shablonlari' })
  getScheduleTemplates(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    return this.doctorsService.getScheduleTemplates(id, req.user);
  }

  @Post(':id/schedule/templates')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Jadval shablonini qo\'shish yoki yangilash (HOSPITAL_ADMIN)' })
  upsertScheduleTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateScheduleTemplateDto,
    @Request() req: any,
  ) {
    return this.doctorsService.upsertScheduleTemplate(id, dto, req.user);
  }

  @Delete(':id/schedule/templates/:templateId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Jadval shablonini o\'chirish (HOSPITAL_ADMIN)' })
  deleteScheduleTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Request() req: any,
  ) {
    return this.doctorsService.deleteScheduleTemplate(id, templateId, req.user);
  }

  // ── Istisnolar / Dam olish / Tanaffus ────────────────────

  @Get(':id/schedule/exceptions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.REGISTRAR, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Shifokor istisnolari va dam olish kunlari ro\'yxati' })
  getScheduleExceptions(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    return this.doctorsService.getScheduleExceptions(id, req.user);
  }

  @Post(':id/schedule/exceptions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Dam olish kuni, tanaffus yoki maxsus vaqt qo\'shish' })
  addScheduleException(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateScheduleExceptionDto,
    @Request() req: any,
  ) {
    return this.doctorsService.addScheduleException(id, dto, req.user);
  }

  @Delete(':id/schedule/exceptions/:exceptionId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Istisnoni o\'chirish' })
  deleteScheduleException(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('exceptionId', ParseUUIDPipe) exceptionId: string,
    @Request() req: any,
  ) {
    return this.doctorsService.deleteScheduleException(id, exceptionId, req.user);
  }
}
