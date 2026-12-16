import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateSpecialtyDto {
  @ApiProperty({ description: 'Yo\'nalish nomi (o\'zbekcha)', example: 'Stomatologiya' })
  @IsNotEmpty({ message: 'nameUz kiritilishi shart' })
  @IsString()
  @MaxLength(200)
  nameUz: string;

  @ApiProperty({ description: 'Yo\'nalish nomi (ruscha)', example: 'Стоматология' })
  @IsNotEmpty({ message: 'nameRu kiritilishi shart' })
  @IsString()
  @MaxLength(200)
  nameRu: string;
}

export class UpdateSpecialtyDto {
  @ApiPropertyOptional({ description: 'Yo\'nalish nomi (o\'zbekcha)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nameUz?: string;

  @ApiPropertyOptional({ description: 'Yo\'nalish nomi (ruscha)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nameRu?: string;

  @ApiPropertyOptional({ description: 'Faol holati' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

