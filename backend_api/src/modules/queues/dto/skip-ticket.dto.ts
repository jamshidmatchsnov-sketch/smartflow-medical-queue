import { IsOptional, IsString, MaxLength, IsBoolean, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class SkipTicketDto {
  @ApiPropertyOptional({ description: 'O\'tkazib yuborish sababi' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional({ description: 'Avtomatik ravishda navbat oxiriga qayta qo\'yish', default: true })
  @IsOptional()
  @IsBoolean()
  autoRequeue?: boolean;

  @ApiPropertyOptional({ description: 'Takroriy skip eventlarini oldini olish uchun idempotency UUID' })
  @IsOptional()
  @IsUUID()
  idempotencyKey?: string;
}

