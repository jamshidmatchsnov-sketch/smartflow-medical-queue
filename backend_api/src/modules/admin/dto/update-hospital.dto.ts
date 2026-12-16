import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import type { WorkingHoursMap } from '../hospital.entity';

export class UpdateHospitalDto {
  @ApiPropertyOptional({
    description: 'Shifoxona rasmiy nomi',
    example: 'Markaziy Klinik Shifoxona',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({
    description: 'STIR raqami (9 ta raqam)',
    example: '305123456',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{9}$/, { message: 'STIR aynan 9 ta raqamdan iborat bo\'lishi kerak' })
  stir?: string;

  @ApiPropertyOptional({
    description: 'Shifoxona manzili',
    example: 'Toshkent sh., Chilonzor tumani, 5-mavze, 12-uy',
  })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({
    description: 'Shifoxona qabulxona telefoni',
    example: '+998712000001',
    maxLength: 30,
  })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({
    description: 'Shifoxona rasmiy elektron pochtasi',
    example: 'info@hospital.uz',
    maxLength: 200,
  })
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

  @ApiPropertyOptional({ description: 'Kenglik (latitude)' })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ description: 'Uzunlik (longitude)' })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ description: 'Viloyat' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  region?: string;

  @ApiPropertyOptional({ description: 'Tuman / shahar' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  district?: string;

  @ApiPropertyOptional({ description: 'Haftalik ish vaqti' })
  @IsOptional()
  @IsObject()
  workingHours?: WorkingHoursMap;

  @ApiPropertyOptional({ description: '24 soat ishlaydimi' })
  @IsOptional()
  @IsBoolean()
  is24Hours?: boolean;

  @ApiPropertyOptional({ description: 'Klinika yo\'nalishlari ID ro\'yxati', type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  specialtyIds?: string[];

  @ApiPropertyOptional({
    description: 'Shifoxona faollik holati',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
