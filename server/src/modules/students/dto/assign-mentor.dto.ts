import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class AssignMentorDto {
  @ApiProperty({ description: 'MentorProfile UUID to assign to this student' })
  @IsUUID()
  mentorId!: string;

  @ApiPropertyOptional({ example: 'Assigned for STEM mentorship' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class UnassignMentorDto {
  @ApiPropertyOptional({ example: 'Mentor unassigned by Admin' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
