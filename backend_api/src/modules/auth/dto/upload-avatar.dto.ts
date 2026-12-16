import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UploadAvatarDto {
  @ApiProperty({ description: 'Base64 yoki data:image/...;base64,... ko\'rinishidagi rasm (<= 2 MB)' })
  @IsNotEmpty({ message: 'Rasm fayli yuborilishi shart' })
  @IsString()
  @MaxLength(3_000_000, { message: 'Rasm hajmi 2 MB dan oshmasligi kerak' })
  imageBase64: string;
}

