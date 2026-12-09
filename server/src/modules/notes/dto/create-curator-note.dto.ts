import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateCuratorNoteDto {
  @ApiProperty({ example: 'Student needs stronger opening narrative in Common App essay.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  body!: string;

  @ApiPropertyOptional({
    example: 'Missed Meeting',
    default: 'General',
    maxLength: 80,
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Admin-only confidential note flag (notifies Admin, hidden from student)',
  })
  @IsOptional()
  @IsBoolean()
  adminOnly?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Curator-only confidential note flag (Admin -> Curator, hidden from student)',
  })
  @IsOptional()
  @IsBoolean()
  curatorOnly?: boolean;
}
