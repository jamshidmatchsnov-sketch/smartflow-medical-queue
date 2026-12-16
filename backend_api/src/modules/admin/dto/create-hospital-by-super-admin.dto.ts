import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { WorkingHoursMap } from '../hospital.entity';

export class CreateHospitalBySuperAdminDto {
  @ApiProperty({ description: 'Klinika nomi', example: 'Urganch Stomatologiya Markazi' })
  @IsNotEmpty({ message: 'Klinika nomi kiritilishi shart' })
  @IsString()
  @MaxLength(200)
  name: string;

  @ApiProperty({ description: 'Klinika telefoni', example: '+998622241122' })
  @IsNotEmpty({ message: 'Klinika telefoni kiritilishi shart' })
  @IsString()
  @MaxLength(30)
  phone: string;

  @ApiPropertyOptional({ description: 'STIR raqami (9 ta raqam)', example: '305123456' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{9}$/, { message: 'STIR aynan 9 ta raqamdan iborat bo\'lishi kerak' })
  stir?: string;

  @ApiProperty({ description: 'Klinika manzili' })
  @IsNotEmpty({ message: 'Manzil kiritilishi shart' })
  @IsString()
  address: string;

  @ApiPropertyOptional({ description: 'Kenglik (latitude)', example: 41.55 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ description: 'Uzunlik (longitude)', example: 60.63 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ description: 'Viloyat', example: 'Xorazm viloyati' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  region?: string;

  @ApiPropertyOptional({ description: 'Tuman / shahar', example: 'Urganch shahri' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  district?: string;

  @ApiPropertyOptional({ description: 'Email', example: 'info@clinic.uz' })
  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string;

  @ApiPropertyOptional({ description: 'Tavsif (o\'zbekcha)' })
  @IsOptional()
  @IsString()
  descriptionUz?: string;

  @ApiPropertyOptional({ description: 'Tavsif (ruscha)' })
  @IsOptional()
  @IsString()
  descriptionRu?: string;

  @ApiPropertyOptional({ description: 'Haftalik ish vaqti' })
  @IsOptional()
  @IsObject()
  workingHours?: WorkingHoursMap;

  @ApiPropertyOptional({ description: '24 soat ishlaydimi', default: false })
  @IsOptional()
  @IsBoolean()
  is24Hours?: boolean;

  @ApiPropertyOptional({ description: 'Yo\'nalishlar ID ro\'yxati', type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  specialtyIds?: string[];

  // ── Klinika admini (har klinikada aynan BITTA) ──

  @ApiProperty({ description: 'Klinika admini ismi', example: 'Jasur' })
  @IsNotEmpty({ message: 'Klinika admini ismi kiritilishi shart' })
  @IsString()
  @MaxLength(100)
  adminFirstName: string;

  @ApiProperty({ description: 'Klinika admini familiyasi', example: 'Rahimov' })
  @IsNotEmpty({ message: 'Klinika admini familiyasi kiritilishi shart' })
  @IsString()
  @MaxLength(100)
  adminLastName: string;

  @ApiProperty({ description: 'Klinika admini telefoni (+998XXXXXXXXX)', example: '+998901112233' })
  @IsNotEmpty({ message: 'Klinika admini telefoni kiritilishi shart' })
  @IsString()
  @MaxLength(30)
  adminPhone: string;

  @ApiPropertyOptional({ description: 'Klinika admini logini (sukut bo\'yicha shifoxona nomi)' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  adminLogin?: string;

  @ApiPropertyOptional({ description: 'Klinika admini paroli (Super Admin o\'zi o\'rnatadi, kamida 8 belgi)' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Admin paroli kamida 8 belgidan iborat bo\'lishi kerak' })
  @MaxLength(128)
  adminPassword?: string;
}

