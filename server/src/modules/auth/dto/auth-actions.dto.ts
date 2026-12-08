import { ApiPropertyOptional } from '@nestjs/swagger';
import { SupportedLocale } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateMyPreferencesDto {
  @ApiPropertyOptional({ enum: SupportedLocale, example: SupportedLocale.RU })
  @IsOptional()
  @IsEnum(SupportedLocale)
  locale?: SupportedLocale;

  @ApiPropertyOptional({ example: 'Asia/Almaty', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
