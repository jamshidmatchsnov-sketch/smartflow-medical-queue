import {
  IsUUID, IsEnum, IsOptional, IsDateString,
  IsString, MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AppointmentType } from '../../../common/enums';

export class CreateAppointmentDto {
  @ApiPropertyOptional({
    description: 'Bemor UUID (faqat REGISTRAR va ADMIN uchun)',
    example: 'f0000000-0000-4000-8000-000000000001',
  })
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @ApiProperty({
    description: 'Shifokor UUID',
    example: 'd0000000-0000-4000-8000-000000000001',
  })
  @IsUUID()
  doctorId: string;

  @ApiPropertyOptional({
    description: 'Xizmat UUID (ixtiyoriy)',
    example: 'c0000000-0000-4000-8000-000000000001',
  })
  @IsOptional()
  @IsUUID()
  serviceId?: string;

  @ApiProperty({
    enum: AppointmentType,
    default: AppointmentType.SCHEDULED,
    description: 'Qabul turi: SCHEDULED (oldindan yozilish) yoki EMERGENCY (shoshilinch)',
    example: AppointmentType.SCHEDULED,
  })
  @IsEnum(AppointmentType)
  type: AppointmentType;

  @ApiPropertyOptional({
    description: 'Qabul boshlanish vaqti (ISO 8601 UTC). SCHEDULED uchun majburiy.',
    example: '2026-11-25T04:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  scheduledStart?: string;

  @ApiPropertyOptional({
    description: 'Qabul tugash vaqti (ISO 8601 UTC). SCHEDULED uchun majburiy.',
    example: '2026-11-25T04:20:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  scheduledEnd?: string;

  @ApiPropertyOptional({
    description: 'Qabul haqida qo\'shimcha izoh yoki shikoyat',
    example: 'Bosh og\'rig\'i va holsizlik',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({
    description: 'Idempotency kaliti (UUID). Bir xil so\'rovni ikki marta yuborishning oldini oladi.',
    example: 'e0000000-0000-4000-8000-000000000001',
  })
  @IsOptional()
  @IsUUID()
  idempotencyKey?: string;
}
