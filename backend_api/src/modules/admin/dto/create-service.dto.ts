import { IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateServiceDto {
  @ApiProperty({
    description: 'Xizmat nomi (o\'zbek tilida)',
    example: 'Kardiolog ko\'rigi',
  })
  @IsNotEmpty({ message: 'nameUz kiritilishi shart' })
  @IsString()
  nameUz: string;

  @ApiProperty({
    description: 'Xizmat nomi (rus tilida)',
    example: 'Консультация кардиолога',
  })
  @IsNotEmpty({ message: 'nameRu kiritilishi shart' })
  @IsString()
  nameRu: string;

  @ApiPropertyOptional({
    description: 'Xizmat ko\'rsatish davomiyligi (daqiqa)',
    example: 30,
    default: 20,
  })
  @IsOptional()
  @IsNumber()
  @Min(5)
  durationMinutes?: number;

  @ApiPropertyOptional({
    description: 'Xizmat narxi (so\'mda)',
    example: 150000,
    default: 0,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;
}

