import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MinLength } from 'class-validator';
import { UserRole } from '../../../common/enums';

export class RegisterDto {
  @ApiProperty({
    description: 'Yangi foydalanuvchi telefon raqami (+998...)',
    example: '+998901234567',
  })
  @IsNotEmpty({ message: 'Telefon raqami kiritilishi shart' })
  @IsString()
  @Matches(/^\+998\d{9}$/, {
    message: 'Telefon raqami formati: +998XXXXXXXXX',
  })
  phone: string;

  @ApiProperty({
    description: 'Foydalanuvchi to\'liq ism-familiyasi',
    example: 'Aziz Rahimov',
  })
  @IsNotEmpty({ message: 'Ism-familiya kiritilishi shart' })
  @IsString()
  fullName: string;

  @ApiProperty({
    description: 'Tizimga kirish paroli (kamida 6 ta belgi)',
    example: 'SecretPass123!',
  })
  @IsNotEmpty({ message: 'Parol kiritilishi shart' })
  @IsString()
  @MinLength(6, { message: 'Parol kamida 6 belgidan iborat bo\'lishi kerak' })
  password: string;

  @ApiPropertyOptional({
    enum: UserRole,
    default: UserRole.PATIENT,
    description: 'Foydalanuvchi roli (standart holatda PATIENT)',
    example: UserRole.PATIENT,
  })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}
