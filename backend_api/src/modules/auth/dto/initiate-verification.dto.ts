import { IsOptional, IsString, IsBoolean } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class InitiateVerificationDto {
  @ApiPropertyOptional({ example: '+998901234567', description: 'Telefon raqami (mock usuli uchun)' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: true, description: 'Shaxsiy ma\'lumotlarni qayta ishlashga rozilik' })
  @IsOptional()
  @IsBoolean()
  consentAccepted?: boolean;
}

