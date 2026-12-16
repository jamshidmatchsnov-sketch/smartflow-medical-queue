import { IsOptional, IsString, IsBoolean } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class VerifyVerificationDto {
  @ApiPropertyOptional({ description: 'Telegram orqali olingan bir martalik token' })
  @IsOptional()
  @IsString()
  token?: string;

  @ApiPropertyOptional({ example: '123456', description: 'Mock OTP kodi' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional({ example: '+998901234567', description: 'Telefon raqami' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'Aziz Rahimov', description: 'Foydalanuvchi to\'liq ismi' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional({ example: true, description: 'Rozilik holati' })
  @IsOptional()
  @IsBoolean()
  consentAccepted?: boolean;

  @ApiPropertyOptional({ example: 'patient', description: 'Kirish portali (patient | staff)' })
  @IsOptional()
  @IsString()
  portal?: 'patient' | 'staff';
}

