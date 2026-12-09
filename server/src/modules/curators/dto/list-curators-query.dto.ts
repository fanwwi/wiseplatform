import { ApiPropertyOptional } from '@nestjs/swagger';
import { CuratorStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { SortOrder } from '../../students/dto/list-students-query.dto';

export enum CuratorSortField {
  CreatedAt = 'createdAt',
  FullName = 'fullName',
  Capacity = 'capacity',
  Rating = 'rating',
}

export class ListCuratorsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Search by fullName, email, specialization, or region' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ enum: CuratorStatus })
  @IsOptional()
  @IsEnum(CuratorStatus)
  status?: CuratorStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  region?: string;

  @ApiPropertyOptional({ enum: CuratorSortField, default: CuratorSortField.CreatedAt })
  @IsOptional()
  @IsEnum(CuratorSortField)
  sortBy: CuratorSortField = CuratorSortField.CreatedAt;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.Desc })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.Desc;
}

export class ListCuratorStudentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    default: false,
    description: 'Include inactive/historical assignments (Admin only)',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeHistory = false;
}
