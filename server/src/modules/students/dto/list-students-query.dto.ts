import { ApiPropertyOptional } from '@nestjs/swagger';
import { StudentStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export enum StudentSortField {
  CreatedAt = 'createdAt',
  FullName = 'fullName',
  Progress = 'cachedProgressPercent',
  JoinedAt = 'joinedAt',
}

export enum SortOrder {
  Asc = 'asc',
  Desc = 'desc',
}

export class ListStudentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Search by name, email, major, country, or city' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ enum: StudentStatus })
  @IsOptional()
  @IsEnum(StudentStatus)
  status?: StudentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  admissionCycleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  groupId?: string;

  @ApiPropertyOptional({ description: 'Filter by student group category (e.g. Honors, General, Summer Programs)' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  groupCategory?: string;

  @ApiPropertyOptional({ description: 'Filter by actively assigned curator UUID (Admin only)' })
  @IsOptional()
  @IsUUID()
  curatorId?: string;

  @ApiPropertyOptional({ description: 'Filter to students without an active Primary Curator' })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  unassignedOnly?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  targetCountry?: string;

  @ApiPropertyOptional({ enum: StudentSortField, default: StudentSortField.CreatedAt })
  @IsOptional()
  @IsEnum(StudentSortField)
  sortBy: StudentSortField = StudentSortField.CreatedAt;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.Desc })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.Desc;
}
