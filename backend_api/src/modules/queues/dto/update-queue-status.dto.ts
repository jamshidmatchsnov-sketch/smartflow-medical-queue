import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QueueStatus } from '../../../common/enums';

export class UpdateQueueStatusDto {
  @ApiProperty({ enum: QueueStatus })
  @IsEnum(QueueStatus)
  status: QueueStatus;

  @ApiPropertyOptional({ description: 'Tanaffus sababi (PAUSED holati uchun)' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  pausedReason?: string;
}

