import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class DevMailboxQueryDto {
  @ApiPropertyOptional({
    description: 'Filter captured emails by recipient email address',
    example: 'student@wise.edu',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  to?: string;

  @ApiPropertyOptional({
    description: 'Filter captured emails by template name',
    example: 'notification-deadline_reminder',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  templateName?: string;

  @ApiPropertyOptional({
    description: 'Maximum number of emails to return (newest first)',
    minimum: 1,
    maximum: 200,
    example: 20,
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : Number(value),
  )
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class DevMailboxLatestQueryDto {
  @ApiPropertyOptional({
    description: 'Filter captured emails by recipient email address',
    example: 'student@wise.edu',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  to?: string;

  @ApiPropertyOptional({
    description: 'Filter captured emails by template name',
    example: 'notification-deadline_reminder',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  templateName?: string;
}
