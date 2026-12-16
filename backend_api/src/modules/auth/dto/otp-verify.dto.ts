import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, Length, Matches } from 'class-validator';

export class OtpVerifyDto {
  @ApiProperty({
    description: 'SMS kod yuborilgan telefon raqami (+998...)',
    example: '+998901234567',
  })
  @IsNotEmpty({ message: 'Telefon raqami kiritilishi shart' })
  @IsString()
  @Matches(/^\+998\d{9}$/, {
    message: 'Telefon raqami formati: +998XXXXXXXXX',
  })
  phone: string;

  @ApiProperty({
    description: '6 xonali SMS tasdiqlash kodi',
    example: '123456',
  })
  @IsNotEmpty({ message: 'SMS kod kiritilishi shart' })
  @IsString()
  @Length(6, 6, { message: 'SMS kod 6 xonali bo\'lishi shart' })
  code: string;

  @ApiPropertyOptional({
    description: 'Yangi bemor uchun to\'liq ism-sharif (F.I.Sh.)',
    example: 'Aziz Rahimov',
  })
  @IsOptional()
  @IsString()
  fullName?: string;
}
