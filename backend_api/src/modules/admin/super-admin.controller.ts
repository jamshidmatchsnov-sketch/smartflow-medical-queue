import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';
import { SuperAdminService } from './super-admin.service';
import { CreateHospitalBySuperAdminDto } from './dto/create-hospital-by-super-admin.dto';
import { UpdateHospitalStatusDto } from './dto/update-hospital-status.dto';
import { UpdateHospitalDto } from './dto/update-hospital.dto';
import { CreateSpecialtyDto, UpdateSpecialtyDto } from './dto/specialty.dto';

@ApiTags('super-admin')
@ApiBearerAuth()
@Controller('super-admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class SuperAdminController {
  constructor(private readonly superAdminService: SuperAdminService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Platforma umumiy statistikasi (SUPER_ADMIN)' })
  getDashboard() {
    return this.superAdminService.getDashboard();
  }

  @Get('hospitals')
  @ApiOperation({ summary: 'Barcha klinikalar ro\'yxati (status filtri, qidiruv)' })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  listHospitals(
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.superAdminService.listHospitals(status, search);
  }

  @Post('hospitals')
  @ApiOperation({ summary: 'Yangi klinika va klinika adminini qo\'shish (JOYIDA, ACTIVE)' })
  @ApiResponse({ status: 201, description: 'Klinika yaratildi, bir martalik vaqtinchalik parol qaytarildi' })
  createHospital(
    @Body() dto: CreateHospitalBySuperAdminDto,
    @Request() req: any,
  ) {
    return this.superAdminService.createHospitalBySuperAdmin(dto, req.user);
  }

  @Patch('hospitals/:id/status')
  @ApiOperation({ summary: 'Klinika holatini o\'zgartirish (ACTIVE / SUSPENDED / REJECTED)' })
  updateHospitalStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHospitalStatusDto,
    @Request() req: any,
  ) {
    return this.superAdminService.updateHospitalStatus(id, dto, req.user);
  }

  @Patch('hospitals/:id')
  @ApiOperation({ summary: 'Istalgan klinikani tahrirlash (audit logga yoziladi)' })
  updateHospital(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHospitalDto,
    @Request() req: any,
  ) {
    return this.superAdminService.updateHospital(id, dto, req.user);
  }

  @Delete('hospitals/:id')
  @ApiOperation({ summary: 'Klinikani va uning bog\'liq yozuvlarini o\'chirish (SUPER_ADMIN)' })
  deleteHospital(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: any,
  ) {
    return this.superAdminService.deleteHospital(id, req.user);
  }

  @Get('specialties')
  @ApiOperation({ summary: 'Global yo\'nalishlar katalogi (SUPER_ADMIN)' })
  listSpecialties() {
    return this.superAdminService.listSpecialties();
  }

  @Post('specialties')
  @ApiOperation({ summary: 'Yangi yo\'nalish qo\'shish (SUPER_ADMIN)' })
  createSpecialty(@Body() dto: CreateSpecialtyDto, @Request() req: any) {
    return this.superAdminService.createSpecialty(dto, req.user);
  }

  @Patch('specialties/:id')
  @ApiOperation({ summary: 'Yo\'nalishni tahrirlash (SUPER_ADMIN)' })
  updateSpecialty(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSpecialtyDto,
    @Request() req: any,
  ) {
    return this.superAdminService.updateSpecialty(id, dto, req.user);
  }

  @Delete('specialties/:id')
  @ApiOperation({ summary: 'Yo\'nalishni o\'chirish yoki nofaol qilish (SUPER_ADMIN)' })
  deleteSpecialty(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    return this.superAdminService.deleteSpecialty(id, req.user);
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'Platforma bo\'yicha audit loglar (SUPER_ADMIN)' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getAuditLogs(@Query('limit') limit?: number) {
    return this.superAdminService.getAuditLogs(limit);
  }
}

