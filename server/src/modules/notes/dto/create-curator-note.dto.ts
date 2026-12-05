import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateCuratorNoteDto {
  @ApiProperty({ example: 'Student needs stronger opening narrative in Common App essay.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  body!: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Admin-only confidential note flag (ignored/forbidden for Curators)',
  })
  @IsOptional()
  @IsBoolean()
  adminOnly?: boolean;
}
