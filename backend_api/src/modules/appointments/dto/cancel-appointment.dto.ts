import {
  IsString, IsOptional, MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class CancelAppointmentDto {
  @ApiPropertyOptional({
    description: 'Bekor qilish sababi',
    example: "Rejalarim o'zgardi, boshqa kunga yozilaman",
    maxLength: 300,
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  cancelReason?: string;
}
