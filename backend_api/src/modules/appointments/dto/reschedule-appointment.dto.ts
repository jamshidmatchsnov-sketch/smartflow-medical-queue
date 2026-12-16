import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RescheduleAppointmentDto {
  @ApiProperty({
    description: 'Yangi boshlanish vaqti (ISO 8601 UTC)',
    example: '2026-11-26T05:00:00.000Z',
  })
  @IsDateString()
  scheduledStart: string;

  @ApiProperty({
    description: 'Yangi tugash vaqti (ISO 8601 UTC)',
    example: '2026-11-26T05:20:00.000Z',
  })
  @IsDateString()
  scheduledEnd: string;

  @ApiPropertyOptional({
    description: 'Ko\'chirish sababi yoki yangi izoh',
    example: 'Boshqa vaqtga ko\'chirish zarurati tug\'ildi',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

