import {
  Controller, Get, Post, Patch,
  Param, Query, Body,
  UseGuards, ParseUUIDPipe, Request,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth,
  ApiQuery, ApiParam, ApiResponse,
} from '@nestjs/swagger';
import { AppointmentsService } from './appointments.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { CancelAppointmentDto } from './dto/cancel-appointment.dto';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';

@ApiTags('appointments')
@Controller('appointments')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  // ── Yaratish ─────────────────────────────────────────────

  @Post()
  @ApiOperation({ summary: 'Yangi qabul yaratish (PATIENT, REGISTRAR, ADMIN)' })
  @ApiResponse({ status: 201, description: 'Qabul muvaffaqiyatli yaratildi' })
  @ApiResponse({ status: 400, description: 'Validatsiya xatosi yoki noto\'g\'ri vaqt oralig\'i' })
  @ApiResponse({ status: 401, description: 'Autentifikatsiya talab qilinadi' })
  @ApiResponse({ status: 404, description: 'Shifokor, xizmat yoki bemor topilmadi' })
  @ApiResponse({ status: 409, description: 'Tanlangan vaqt oralig\'i allaqachon band' })
  create(@Body() dto: CreateAppointmentDto, @Request() req: any) {
    return this.appointmentsService.create(dto, req.user);
  }

  // ── Ko'rish ───────────────────────────────────────────────

  @Get('my')
  @ApiOperation({ summary: 'Mening qabullarim (PATIENT)' })
  @ApiResponse({ status: 200, description: 'Bemorning qabullari ro\'yxati' })
  @ApiResponse({ status: 401, description: 'Autentifikatsiya talab qilinadi' })
  findMine(@Request() req: any) {
    return this.appointmentsService.findMyAppointments(req.user.id || req.user.sub);
  }

  @Get('doctor/:doctorId')
  @UseGuards(RolesGuard)
  @Roles(UserRole.DOCTOR, UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Shifokor qabullari (DOCTOR/REGISTRAR/HOSPITAL_ADMIN)' })
  @ApiParam({ name: 'doctorId', type: 'string', format: 'uuid' })
  @ApiQuery({ name: 'date', required: false, description: 'Sana (YYYY-MM-DD)' })
  @ApiResponse({ status: 200, description: 'Shifokor qabullari ro\'yxati' })
  @ApiResponse({ status: 401, description: 'Autentifikatsiya talab qilinadi' })
  @ApiResponse({ status: 403, description: 'Boshqa shifokor qabullarini ko\'rish taqiqlanadi' })
  findDoctorAppointments(
    @Param('doctorId', ParseUUIDPipe) doctorId: string,
    @Request() req: any,
    @Query('date') date?: string,
  ) {
    return this.appointmentsService.findDoctorAppointments(doctorId, req.user, date);
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles(UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Klinika qabullari (REGISTRAR/HOSPITAL_ADMIN/SUPER_ADMIN)' })
  @ApiQuery({ name: 'date', required: false, description: 'Sana (YYYY-MM-DD)' })
  @ApiResponse({ status: 200, description: 'Barcha qabullar ro\'yxati' })
  @ApiResponse({ status: 401, description: 'Autentifikatsiya talab qilinadi' })
  @ApiResponse({ status: 403, description: 'Faqat klinika xodimlari uchun' })
  findAll(@Request() req: any, @Query('date') date?: string) {
    return this.appointmentsService.findAll(date, req.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Qabul ma\'lumoti (IDOR himoyalangan)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Qabul tafsilotlari' })
  @ApiResponse({ status: 401, description: 'Autentifikatsiya talab qilinadi' })
  @ApiResponse({ status: 403, description: 'Boshqa bemorning qabuliga kirish taqiqlanadi (IDOR himoyasi)' })
  @ApiResponse({ status: 404, description: 'Qabul topilmadi' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    return this.appointmentsService.findOne(id, req.user);
  }

  // ── Ko'chirish (Reschedule) ───────────────────────────────

  @Patch(':id/reschedule')
  @ApiOperation({ summary: 'Qabul vaqtini ko\'chirish (PATIENT, REGISTRAR, ADMIN)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Qabul muvaffaqiyatli ko\'chirildi' })
  @ApiResponse({ status: 400, description: 'Validatsiya xatosi yoki bekor qilingan qabul' })
  @ApiResponse({ status: 401, description: 'Autentifikatsiya talab qilinadi' })
  @ApiResponse({ status: 403, description: 'Boshqa bemorning qabulini ko\'chirish taqiqlanadi' })
  @ApiResponse({ status: 404, description: 'Qabul topilmadi' })
  @ApiResponse({ status: 409, description: 'Yangi tanlangan vaqt oralig\'i allaqachon band' })
  reschedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleAppointmentDto,
    @Request() req: any,
  ) {
    return this.appointmentsService.reschedule(id, dto, req.user);
  }

  // ── Bekor qilish ──────────────────────────────────────────

  @Patch(':id/cancel')
  @ApiOperation({ summary: 'Qabulni bekor qilish' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Qabul muvaffaqiyatli bekor qilindi' })
  @ApiResponse({ status: 400, description: 'Allaqachon bekor qilingan yoki yakunlangan qabul' })
  @ApiResponse({ status: 401, description: 'Autentifikatsiya talab qilinadi' })
  @ApiResponse({ status: 403, description: 'Boshqa bemorning qabulini bekor qilish taqiqlanadi' })
  @ApiResponse({ status: 404, description: 'Qabul topilmadi' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelAppointmentDto,
    @Request() req: any,
  ) {
    return this.appointmentsService.cancel(id, dto, req.user);
  }
}
