import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DayOfWeek,
  RecognitionBadgeType,
  UserStatus,
} from '../../../common/enums';

export class CreateClinicDirectorDto {
  @ApiProperty({ description: 'Direktor / Monitoring mas\'uli ismi', example: 'Otabek' })
  @IsNotEmpty({ message: 'Ismi kiritilishi shart' })
  @IsString()
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ description: 'Familiyasi', example: 'Rahimov' })
  @IsNotEmpty({ message: 'Familiyasi kiritilishi shart' })
  @IsString()
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ description: 'Telefon raqami (+998XXXXXXXXX)', example: '+998901234569' })
  @IsNotEmpty({ message: 'Telefon raqami kiritilishi shart' })
  @IsString()
  @MaxLength(30)
  phone: string;

  @ApiPropertyOptional({ description: 'Shaxsiy kabinet logini (ixtiyoriy)' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  login?: string;

  @ApiPropertyOptional({ description: 'Shaxsiy kabinet paroli (kamida 8 belgi)' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Parol kamida 8 belgidan iborat bo\'lishi kerak' })
  @MaxLength(128)
  password?: string;
}

export class CreateStaffRecognitionDto {
  @ApiProperty({ description: 'Taqdirlanayotgan xodim user ID (UUID)' })
  @IsUUID('4', { message: 'Xodim tanlanishi shart' })
  staffUserId: string;

  @ApiProperty({ enum: RecognitionBadgeType, default: RecognitionBadgeType.APPRECIATION })
  @IsEnum(RecognitionBadgeType)
  badgeType: RecognitionBadgeType;

  @ApiProperty({ description: 'Taqdirlash sarlavhasi', example: 'Oyning eng faol shifokori' })
  @IsNotEmpty({ message: 'Sarlavha kiritilishi shart' })
  @IsString()
  @MaxLength(180)
  title: string;

  @ApiPropertyOptional({ description: 'Izoh yoki mukofot sababi' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class CreateClinicDoctorDto {
  @ApiProperty({ description: 'Shifokor ismi', example: 'Azizbek' })
  @IsNotEmpty({ message: 'Ismi kiritilishi shart' })
  @IsString()
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ description: 'Shifokor familiyasi', example: 'Tursunov' })
  @IsNotEmpty({ message: 'Familiyasi kiritilishi shart' })
  @IsString()
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ description: 'Telefon raqami (+998XXXXXXXXX)', example: '+998901234567' })
  @IsNotEmpty({ message: 'Telefon raqami kiritilishi shart' })
  @IsString()
  @MaxLength(30)
  phone: string;

  @ApiProperty({ description: 'Yo\'nalish ID (UUID)' })
  @IsUUID('4', { message: 'Yo\'nalish tanlanishi shart' })
  specialtyId: string;

  @ApiPropertyOptional({ description: 'Xona raqami', example: '204' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  roomNumber?: string;

  @ApiPropertyOptional({ description: 'Tajriba (yil)', example: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(70)
  experienceYears?: number;

  @ApiPropertyOptional({ description: 'Biografiya (o\'zbekcha)' })
  @IsOptional()
  @IsString()
  bioUz?: string;

  @ApiPropertyOptional({ description: 'Biografiya (ruscha)' })
  @IsOptional()
  @IsString()
  bioRu?: string;

  @ApiPropertyOptional({ description: 'Ish kunlari', enum: DayOfWeek, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(DayOfWeek, { each: true })
  workDays?: DayOfWeek[];

  @ApiPropertyOptional({ description: 'Ish boshlanish vaqti (HH:MM)', example: '09:00' })
  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/, { message: 'startTime HH:MM formatida bo\'lishi kerak' })
  startTime?: string;

  @ApiPropertyOptional({ description: 'Ish tugash vaqti (HH:MM)', example: '17:00' })
  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/, { message: 'endTime HH:MM formatida bo\'lishi kerak' })
  endTime?: string;

  @ApiPropertyOptional({ description: 'Slot davomiyligi (daqiqa)', example: 20 })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(120)
  slotDurationMinutes?: number;

  @ApiPropertyOptional({ description: 'Shifokor shaxsiy kabineti logini (ixtiyoriy)' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  login?: string;

  @ApiPropertyOptional({ description: 'Shifokor shaxsiy kabineti paroli (Admin o\'zi o\'rnatadi, kamida 8 belgi)' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Parol kamida 8 belgidan iborat bo\'lishi kerak' })
  @MaxLength(128)
  password?: string;
}

export class CreateClinicRegistrarDto {
  @ApiProperty({ description: 'Registrator ismi', example: 'Madina' })
  @IsNotEmpty({ message: 'Ismi kiritilishi shart' })
  @IsString()
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ description: 'Registrator familiyasi', example: 'Alimova' })
  @IsNotEmpty({ message: 'Familiyasi kiritilishi shart' })
  @IsString()
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ description: 'Telefon raqami (+998XXXXXXXXX)', example: '+998901234568' })
  @IsNotEmpty({ message: 'Telefon raqami kiritilishi shart' })
  @IsString()
  @MaxLength(30)
  phone: string;

  @ApiPropertyOptional({ description: 'Registrator shaxsiy kabineti paroli (kamida 8 belgi)' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Parol kamida 8 belgidan iborat bo\'lishi kerak' })
  @MaxLength(128)
  password?: string;
}

export class UpdateStaffStatusDto {
  @ApiProperty({ enum: [UserStatus.ACTIVE, UserStatus.INACTIVE] })
  @IsEnum(UserStatus)
  status: UserStatus;
}

