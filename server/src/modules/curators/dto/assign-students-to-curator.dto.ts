import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CuratorAssignmentRole } from '@prisma/client';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class AssignStudentsToCuratorDto {
  @ApiProperty({ type: [String], description: 'StudentProfile UUIDs to assign' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  studentIds!: string[];

  @ApiProperty({
    enum: CuratorAssignmentRole,
    default: CuratorAssignmentRole.PRIMARY,
  })
  @IsEnum(CuratorAssignmentRole)
  assignmentRole: CuratorAssignmentRole = CuratorAssignmentRole.PRIMARY;

  @ApiPropertyOptional({ example: 'Fall 2027 cohort workload balancing' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
