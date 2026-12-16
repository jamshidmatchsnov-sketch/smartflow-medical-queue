import { IsEnum, IsString, Matches, IsInt, Min, Max, IsBoolean, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DayOfWeek } from '../../../common/enums';

export class CreateScheduleTemplateDto {
  @ApiProperty({
    enum: DayOfWeek,
    description: 'Hafta kuni (1=Dushanba, 2=Seshanba, ..., 7=Yakshanba)',
    example: DayOfWeek.MONDAY,
  })
  @IsEnum(DayOfWeek)
  dayOfWeek: DayOfWeek;

  @ApiProperty({
    description: 'Ish kuni boshlanish vaqti (HH:mm)',
    example: '09:00',
  })
  @IsString()
  @Matches(/^\d{2}:\d{2}$/, { message: "startTime HH:mm formatida bo'lishi kerak" })
  startTime: string;

  @ApiProperty({
    description: 'Ish kuni tugash vaqti (HH:mm)',
    example: '17:00',
  })
  @IsString()
  @Matches(/^\d{2}:\d{2}$/, { message: "endTime HH:mm formatida bo'lishi kerak" })
  endTime: string;

  @ApiPropertyOptional({
    description: 'Har bir slot davomiyligi (daqiqa)',
    example: 20,
    default: 20,
  })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  slotDurationMinutes?: number;

  @ApiPropertyOptional({
    description: 'Shablon faollik holati',
    example: true,
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
