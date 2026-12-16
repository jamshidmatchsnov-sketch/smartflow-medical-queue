import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  ParseUUIDPipe,
  Request,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { QueuesService } from './queues.service';
import { CheckInDto } from './dto/check-in.dto';
import { SkipTicketDto } from './dto/skip-ticket.dto';
import { UpdateQueueStatusDto } from './dto/update-queue-status.dto';
import { ReceptionWalkInDto } from './dto/reception-walk-in.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';

@ApiTags('queues')
@Controller('queues')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class QueuesController {
  constructor(private readonly queuesService: QueuesService) {}

  @Get('today')
  @ApiOperation({ summary: 'Bugungi jonli navbatlar ro\'yxati (rolga mos)' })
  @ApiQuery({ name: 'doctorId', required: false, type: String })
  @ApiQuery({ name: 'date', required: false, description: 'Sana (YYYY-MM-DD)' })
  getTodayQueues(
    @Request() req: any,
    @Query('doctorId') doctorId?: string,
    @Query('date') date?: string,
  ) {
    return this.queuesService.getTodayQueuesForUser(req.user, doctorId, date);
  }

  @Get('my')
  @ApiOperation({ summary: 'Bemorning bugungi faol navbatlari' })
  @ApiQuery({ name: 'date', required: false, description: 'Sana (YYYY-MM-DD)' })
  getMyQueues(@Request() req: any, @Query('date') date?: string) {
    const userId = req.user.id || req.user.sub;
    return this.queuesService.getMyActiveQueues(userId, date);
  }

  @Post('reception/walk-in')
  @UseGuards(RolesGuard)
  @Roles(UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Qabulxona: kelgan bemorni ro\'yxatga olish, to\'lovni qabul qilish va navbat chekini chiqarish' })
  registerReceptionWalkIn(@Body() dto: ReceptionWalkInDto, @Request() req: any) {
    return this.queuesService.registerReceptionWalkIn(dto, req.user);
  }

  @Get('reception/today')
  @UseGuards(RolesGuard)
  @Roles(UserRole.REGISTRAR, UserRole.DIRECTOR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Qabulxona: bugungi berilgan navbat cheklari va to\'lovlar ro\'yxati' })
  @ApiQuery({ name: 'date', required: false, description: 'Sana (YYYY-MM-DD)' })
  getTodayReceptionTickets(@Request() req: any, @Query('date') date?: string) {
    return this.queuesService.getTodayReceptionTickets(req.user, date);
  }

  @Get('doctor/:doctorId')
  @ApiOperation({ summary: 'Shifokor navbat snapshotini olish (kerak bo\'lsa yaratadi)' })
  @ApiParam({ name: 'doctorId', type: 'string', format: 'uuid' })
  @ApiQuery({ name: 'date', required: false, description: 'Sana (YYYY-MM-DD)' })
  getDoctorQueue(
    @Param('doctorId', ParseUUIDPipe) doctorId: string,
    @Request() req: any,
    @Query('date') date?: string,
  ) {
    return this.queuesService.getDoctorQueueSnapshot(doctorId, req.user, date);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Navbat snapshotini olish' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Navbat snapshot ma\'lumotlari' })
  getSnapshot(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    return this.queuesService.getQueueSnapshot(id, req.user);
  }

  @Post(':id/check-in')
  @ApiOperation({ summary: 'Kelganini belgilash (check-in) yoki jonli navbatga qo\'shilish' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  checkIn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckInDto,
    @Request() req: any,
  ) {
    return this.queuesService.checkIn(id, dto, req.user);
  }

  @Post(':id/call-next')
  @UseGuards(RolesGuard)
  @Roles(UserRole.DOCTOR, UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Navbatdagi keyingi bemorni chaqirish' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  callNext(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    return this.queuesService.callNext(id, req.user);
  }

  @Post(':id/tickets/:ticketId/start')
  @UseGuards(RolesGuard)
  @Roles(UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Chaqirilgan bemor qabulini boshlash (IN_PROGRESS)' })
  startTicket(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Request() req: any,
  ) {
    return this.queuesService.startTicket(id, ticketId, req.user);
  }

  @Post(':id/tickets/:ticketId/complete')
  @UseGuards(RolesGuard)
  @Roles(UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Qabulni yakunlash (COMPLETED)' })
  completeTicket(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Request() req: any,
  ) {
    return this.queuesService.completeTicket(id, ticketId, req.user);
  }

  @Post(':id/tickets/:ticketId/skip')
  @UseGuards(RolesGuard)
  @Roles(UserRole.DOCTOR, UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Kelmagan bemorni o\'tkazib yuborish (skip + reorder)' })
  skipTicket(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() dto: SkipTicketDto,
    @Request() req: any,
  ) {
    return this.queuesService.skipTicket(id, ticketId, dto, req.user, false);
  }

  @Post(':id/tickets/:ticketId/requeue')
  @UseGuards(RolesGuard)
  @Roles(UserRole.DOCTOR, UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'O\'tkazib yuborilgan bemorni navbat oxiriga qayta qo\'shish' })
  requeueTicket(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Request() req: any,
  ) {
    return this.queuesService.requeueTicket(id, ticketId, req.user);
  }

  @Patch(':id/status')
  @UseGuards(RolesGuard)
  @Roles(UserRole.DOCTOR, UserRole.REGISTRAR, UserRole.HOSPITAL_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Navbat holatini o\'zgartirish (ACTIVE / PAUSED / COMPLETED)' })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQueueStatusDto,
    @Request() req: any,
  ) {
    return this.queuesService.updateQueueStatus(id, dto, req.user);
  }
}

