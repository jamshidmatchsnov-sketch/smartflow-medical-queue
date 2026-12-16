import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class LoginStartDto {
  @ApiProperty({ example: '+998901234567', description: 'O\'zbekiston telefon raqami' })
  @IsString()
  phone: string;
}

