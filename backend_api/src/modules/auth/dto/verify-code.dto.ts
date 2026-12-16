import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';

export class VerifyCodeDto {
  @ApiProperty({ example: '+998901234567', description: 'Telefon raqami' })
  @IsString()
  phone: string;

  @ApiProperty({ example: '123456', description: 'Telegram bot yuborgan 6 xonali tasdiqlash kodi' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Tasdiqlash kodi 6 ta raqamdan iborat bo\'lishi kerak' })
  code: string;

  @ApiPropertyOptional({ description: 'Ro\'yxatdan o\'tish / bog\'lash bir martalik sessiya tokeni' })
  @IsOptional()
  @IsString()
  sessionToken?: string;
}

