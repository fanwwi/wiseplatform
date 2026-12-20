import { ApiPropertyOptional } from '@nestjs/swagger';
import { MentorStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export enum MentorSortField {
  CreatedAt = 'createdAt',
  FullName = 'fullName',
  Capacity = 'capacity',
  Rating = 'rating',
}

export class ListMentorsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ enum: MentorStatus })
  @IsOptional()
  @IsEnum(MentorStatus)
  status?: MentorStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(120)
  region?: string;

  @ApiPropertyOptional({ enum: MentorSortField, default: MentorSortField.CreatedAt })
  @IsOptional()
  @IsEnum(MentorSortField)
  sortBy: MentorSortField = MentorSortField.CreatedAt;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}

export class ListMentorStudentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    default: false,
    description: 'Include ended assignments (Admin only; Mentors always see active assignments only)',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeHistory?: boolean = false;
}
