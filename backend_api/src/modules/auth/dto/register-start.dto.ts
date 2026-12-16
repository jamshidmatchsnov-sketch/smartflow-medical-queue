import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, MinLength, MaxLength } from 'class-validator';

export class RegisterStartDto {
  @ApiProperty({ example: 'Azizbek', description: 'Foydalanuvchi ismi' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ example: 'Karimov', description: 'Foydalanuvchi familiyasi' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ example: '+998901234567', description: 'O\'zbekiston telefon raqami' })
  @IsString()
  phone: string;

  @ApiProperty({ example: true, description: 'Shaxsiy ma\'lumotlarni qayta ishlashga rozilik' })
  @IsBoolean()
  consentAccepted: boolean;
}

