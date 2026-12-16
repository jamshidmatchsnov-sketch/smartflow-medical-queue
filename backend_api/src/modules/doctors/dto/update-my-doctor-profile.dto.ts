import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateMyDoctorProfileDto {
  @ApiPropertyOptional({ description: 'Shifokor ismi', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ description: 'Shifokor familiyasi', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ description: 'Xona raqami', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  roomNumber?: string;

  @ApiPropertyOptional({ description: 'Ish tajribasi (yil)', minimum: 0, maximum: 70 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(70)
  experienceYears?: number;

  @ApiPropertyOptional({ description: 'Biografiya (o\'zbekcha)' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bioUz?: string;

  @ApiPropertyOptional({ description: 'Biografiya (ruscha)' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bioRu?: string;
}

