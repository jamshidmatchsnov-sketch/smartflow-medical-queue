import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class OtpRequestDto {
  @ApiProperty({
    example: '+998901234567',
    description: 'Xalqaro formatdagi telefon raqami (+998...)',
  })
  @IsNotEmpty({ message: 'Telefon raqami kiritilishi shart' })
  @IsString()
  @Matches(/^\+998\d{9}$/, {
    message: 'Telefon raqami formati: +998XXXXXXXXX (masalan +998901234567)',
  })
  phone: string;
}
