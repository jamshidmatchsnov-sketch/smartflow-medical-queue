import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@ApiTags('notifications')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('my')
  @ApiOperation({ summary: 'Foydalanuvchining bildirishnomalari' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  findMine(@Request() req: any, @Query('limit') limit?: number) {
    const userId = req.user.id || req.user.sub;
    return this.notificationsService.findMyNotifications(userId, limit ? Number(limit) : 50);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Bildirishnomani o\'qilgan deb belgilash' })
  markAsRead(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    const userId = req.user.id || req.user.sub;
    return this.notificationsService.markAsRead(id, userId);
  }
}

