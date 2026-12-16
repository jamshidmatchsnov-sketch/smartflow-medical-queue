import {
  IsString, IsOptional, IsDateString,
  IsEnum,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ScheduleExceptionType } from '../doctor-schedule-exception.entity';

export class CreateScheduleExceptionDto {
  @ApiProperty({
    description: 'Istisno sanasi (YYYY-MM-DD)',
    example: '2026-11-25',
  })
  @IsDateString()
  exceptionDate: string;

  @ApiProperty({
    enum: ScheduleExceptionType,
    description: 'Istisno turi (DAY_OFF, BREAK, SHORT_DAY, EXTRA_WORKING)',
    example: ScheduleExceptionType.BREAK,
  })
  @IsEnum(ScheduleExceptionType)
  exceptionType: ScheduleExceptionType;

  @ApiPropertyOptional({
    description: 'Boshlanish vaqti (HH:mm, tanaffus yoki qisqa kun uchun)',
    example: '13:00',
  })
  @IsOptional()
  @IsString()
  startTime?: string;

  @ApiPropertyOptional({
    description: 'Tugash vaqti (HH:mm, tanaffus yoki qisqa kun uchun)',
    example: '14:00',
  })
  @IsOptional()
  @IsString()
  endTime?: string;

  @ApiPropertyOptional({
    description: 'Istisno sababi',
    example: 'Tushlik tanaffusi',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}
