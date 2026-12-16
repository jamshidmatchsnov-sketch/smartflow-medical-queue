import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class PasswordResetStartDto {
  @ApiProperty({ description: 'Bemor telefon raqami (+998XXXXXXXXX)', example: '+998901234567' })
  @IsNotEmpty({ message: 'Telefon raqami kiritilishi shart' })
  @IsString()
  @MaxLength(30)
  phone: string;
}

