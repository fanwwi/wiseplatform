import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class AssignStudentsToMentorDto {
  @ApiProperty({ type: [String], description: 'Student profile UUIDs to assign to this mentor' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  studentIds!: string[];

  @ApiPropertyOptional({ example: 'STEM essay mentorship' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class UnassignStudentFromMentorDto {
  @ApiPropertyOptional({ example: 'Reassigned to another mentor' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
