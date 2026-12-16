import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    description: 'Telefon raqami (+998...) yoki login (shifoxona nomi)',
    example: '+998901234567',
  })
  @IsNotEmpty({ message: 'Login yoki telefon raqami kiritilishi shart' })
  @IsString()
  @MinLength(2, { message: 'Login yoki telefon raqami kamida 2 belgidan iborat bo\'lishi kerak' })
  @MaxLength(150)
  phone: string;

  @ApiProperty({
    description: 'Foydalanuvchi maxfiy paroli (kamida 6 ta belgi)',
    example: 'SecretPass123!',
  })
  @IsNotEmpty({ message: 'Parol kiritilishi shart' })
  @IsString()
  @MinLength(6, { message: 'Parol kamida 6 belgidan iborat bo\'lishi kerak' })
  password: string;
}
