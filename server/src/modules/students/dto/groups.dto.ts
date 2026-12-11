import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export const GROUP_COLOR_PALETTE = [
  'BLUE',
  'PURPLE',
  'GREEN',
  'ORANGE',
  'RED',
  'TEAL',
  'INDIGO',
  'PINK',
  'AMBER',
  'SLATE',
] as const;

export type GroupColorKey = (typeof GROUP_COLOR_PALETTE)[number];

export class ListStudentGroupsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  mainGroupId?: string;

  @ApiPropertyOptional({ enum: GROUP_COLOR_PALETTE })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(GROUP_COLOR_PALETTE)
  color?: GroupColorKey;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class CreateStudentGroupDto {
  @ApiProperty({ example: 'Fall 2027 — Ivy & Top 20', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'Honors', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ enum: GROUP_COLOR_PALETTE, default: 'BLUE' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(GROUP_COLOR_PALETTE)
  color?: GroupColorKey;

  @ApiPropertyOptional({ format: 'uuid', description: 'Optional parent main group UUID to create a subgroup' })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsUUID('4')
  parentGroupId?: string | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateStudentGroupDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: 'Honors', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ enum: GROUP_COLOR_PALETTE })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(GROUP_COLOR_PALETTE)
  color?: GroupColorKey;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsUUID('4')
  parentGroupId?: string | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class ManageGroupMembersDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  studentIds!: string[];
}
