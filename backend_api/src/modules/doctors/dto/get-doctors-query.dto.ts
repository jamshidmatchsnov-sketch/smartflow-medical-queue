import { IsOptional, IsUUID, IsString, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class GetDoctorsQueryDto {
  @ApiPropertyOptional({
    description: 'Mutaxassislik UUID bo\'yicha saralash',
    example: 'b0000000-0000-4000-8000-000000000001',
  })
  @IsOptional()
  @IsUUID()
  specialtyId?: string;

  @ApiPropertyOptional({
    description: 'Klinika UUID bo\'yicha saralash',
    example: 'a0000000-0000-4000-8000-000000000001',
  })
  @IsOptional()
  @IsUUID()
  hospitalId?: string;

  @ApiPropertyOptional({
    description: 'Shifokor ismi yoki familiyasi bo\'yicha qidiruv',
    example: 'Alisher',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Sahifa raqami (pagination)',
    default: 1,
    example: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Har bir sahifadagi yozuvlar soni (limit)',
    default: 10,
    example: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;
}

