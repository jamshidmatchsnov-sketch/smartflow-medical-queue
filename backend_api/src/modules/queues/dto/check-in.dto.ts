import { IsOptional, IsUUID, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class CheckInDto {
  @ApiPropertyOptional({ description: 'Oldindan yaratilgan qabul ID (SCHEDULED/BOOKED)' })
  @IsOptional()
  @IsUUID()
  appointmentId?: string;

  @ApiPropertyOptional({ description: 'Chaqirilgan ticket ID (grace-period check-in uchun)' })
  @IsOptional()
  @IsUUID()
  ticketId?: string;

  @ApiPropertyOptional({ description: 'Bemor ID (REGISTRAR/ADMIN/DOCTOR walk-in uchun)' })
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @ApiPropertyOptional({ description: 'Xizmat ID (walk-in qabul uchun)' })
  @IsOptional()
  @IsUUID()
  serviceId?: string;

  @ApiPropertyOptional({ description: 'Izoh yoki shikoyat' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({ description: 'Idempotency kaliti (UUID)' })
  @IsOptional()
  @IsUUID()
  idempotencyKey?: string;
}

