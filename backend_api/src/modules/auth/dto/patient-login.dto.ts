import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class PatientLoginDto {
  @ApiProperty({ description: 'Bemor ismi', example: 'Azizbek' })
  @IsNotEmpty({ message: 'Ism kiritilishi shart' })
  @IsString()
  @MinLength(2, { message: 'Ism kamida 2 belgidan iborat bo\'lishi kerak' })
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ description: 'Bemor familiyasi', example: 'Karimov' })
  @IsNotEmpty({ message: 'Familiya kiritilishi shart' })
  @IsString()
  @MinLength(2, { message: 'Familiya kamida 2 belgidan iborat bo\'lishi kerak' })
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ description: 'Bemor shaxsiy paroli (kamida 4 belgi)', example: '4582' })
  @IsNotEmpty({ message: 'Parol kiritilishi shart' })
  @IsString()
  @MinLength(4, { message: 'Parol kamida 4 belgidan iborat bo\'lishi kerak' })
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({
    description: 'Bir xil ism-familiyali foydalanuvchilar bo\'lganda aniqlashtirish uchun telefon raqami',
    example: '+998901234567',
  })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;
}

