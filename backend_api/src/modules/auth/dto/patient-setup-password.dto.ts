import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class PatientSetupPasswordDto {
  @ApiPropertyOptional({ description: 'Bemor ismi', example: 'Azizbek' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Ism kamida 2 belgidan iborat bo\'lishi kerak' })
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ description: 'Bemor familiyasi', example: 'Karimov' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Familiya kamida 2 belgidan iborat bo\'lishi kerak' })
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ description: 'Yangi parol (kamida 4 belgi, masalan 4 xonali PIN)', minLength: 4 })
  @IsOptional()
  @IsString()
  @MinLength(4, { message: 'Parol kamida 4 belgidan iborat bo\'lishi kerak' })
  @MaxLength(128)
  newPassword?: string;

  @ApiPropertyOptional({ description: 'Joriy parol (ixtiyoriy ravishda parolni keyinchalik o\'zgartirishda)' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  currentPassword?: string;
}

