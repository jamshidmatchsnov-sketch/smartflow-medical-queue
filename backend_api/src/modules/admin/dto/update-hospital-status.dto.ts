import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { HospitalStatus } from '../../../common/enums';

export class UpdateHospitalStatusDto {
  @ApiProperty({ enum: HospitalStatus, description: 'Yangi holat' })
  @IsEnum(HospitalStatus, { message: 'Holat PENDING, ACTIVE, REJECTED yoki SUSPENDED bo\'lishi kerak' })
  status: HospitalStatus;

  @ApiPropertyOptional({ description: 'Rad etish sababi (REJECTED uchun majburiy)' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  rejectionReason?: string;
}

