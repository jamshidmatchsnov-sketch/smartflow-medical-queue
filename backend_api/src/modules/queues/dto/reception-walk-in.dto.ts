import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaymentMethod } from '../../../common/enums';

export class ReceptionWalkInDto {
  @ApiProperty({ description: 'Kelgan bemor ismi', example: 'Sardor' })
  @IsNotEmpty({ message: 'Bemor ismi kiritilishi shart' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ description: 'Kelgan bemor familiyasi', example: 'Qodirov' })
  @IsNotEmpty({ message: 'Bemor familiyasi kiritilishi shart' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ description: 'Bemor telefon raqami (+998XXXXXXXXX)', example: '+998901234567' })
  @IsNotEmpty({ message: 'Telefon raqami kiritilishi shart' })
  @IsString()
  @MaxLength(30)
  phone: string;

  @ApiProperty({ description: 'Shifokor ID (UUID)' })
  @IsUUID('4', { message: 'Shifokor tanlanishi shart' })
  doctorId: string;

  @ApiPropertyOptional({ description: 'Xizmat ID (UUID)' })
  @IsOptional()
  @IsUUID('4')
  serviceId?: string;

  @ApiProperty({ description: 'To\'lov turi (CASH, CARD, FREE)', enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @ApiPropertyOptional({ description: 'To\'lov summasi (so\'m)', example: 80000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  paymentAmount?: number;

  @ApiPropertyOptional({ description: 'Qo\'shimcha qisqa izoh' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

