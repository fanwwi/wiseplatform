import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsUUID } from 'class-validator';

export class StatisticsQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.999Z' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ description: 'Optional admission cycle filter (Admin stats)' })
  @IsOptional()
  @IsUUID()
  admissionCycleId?: string;

  @ApiPropertyOptional({ description: 'Target individual student UUID (Admin or authorized Curator)' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ description: 'Target individual curator UUID (Admin only)' })
  @IsOptional()
  @IsUUID()
  curatorId?: string;

  @ApiPropertyOptional({ description: 'Target individual mentor UUID (Admin only)' })
  @IsOptional()
  @IsUUID()
  mentorId?: string;
}
