import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ChangePasswordDto {
  @ApiProperty({ description: 'Joriy parol (yoki vaqtinchalik parol)' })
  @IsNotEmpty({ message: 'Joriy parol kiritilishi shart' })
  @IsString()
  currentPassword: string;

  @ApiProperty({ description: 'Yangi parol (kamida 8 belgi)', minLength: 8 })
  @IsNotEmpty({ message: 'Yangi parol kiritilishi shart' })
  @IsString()
  @MinLength(8, { message: 'Yangi parol kamida 8 belgidan iborat bo\'lishi kerak' })
  @MaxLength(128)
  newPassword: string;
}

