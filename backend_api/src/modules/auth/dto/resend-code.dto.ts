import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class ResendCodeDto {
  @ApiProperty({ example: '+998901234567', description: 'Telefon raqami' })
  @IsString()
  phone: string;

  @ApiPropertyOptional({ description: 'Faol sessiya tokeni (ixtiyoriy)' })
  @IsOptional()
  @IsString()
  sessionToken?: string;
}

