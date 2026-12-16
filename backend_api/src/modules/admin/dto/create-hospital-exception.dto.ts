import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateHospitalExceptionDto {
  @ApiProperty({ description: 'Sana (YYYY-MM-DD)', example: '2026-03-21' })
  @IsNotEmpty({ message: 'Sana kiritilishi shart' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Sana YYYY-MM-DD formatida bo\'lishi kerak' })
  exceptionDate: string;

  @ApiProperty({ description: 'To\'liq yopiqmi (dam olish / bayram)', default: true })
  @IsBoolean()
  isClosed: boolean;

  @ApiPropertyOptional({ description: 'Ochilish vaqti (HH:MM)', example: '09:00' })
  @IsOptional()
  @Matches(/^\d{2}:\d{2}(:\d{2})?$/, { message: 'Vaqt HH:MM formatida bo\'lishi kerak' })
  openTime?: string;

  @ApiPropertyOptional({ description: 'Yopilish vaqti (HH:MM)', example: '14:00' })
  @IsOptional()
  @Matches(/^\d{2}:\d{2}(:\d{2})?$/, { message: 'Vaqt HH:MM formatida bo\'lishi kerak' })
  closeTime?: string;

  @ApiPropertyOptional({ description: 'Sabab (masalan: Navro\'z bayrami)' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

