import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class AssignPrimaryCuratorDto {
  @ApiProperty({ description: 'CuratorProfile UUID to assign as Primary Curator' })
  @IsUUID()
  curatorId!: string;

  @ApiPropertyOptional({ example: 'Aligned with US STEM specialization' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'If true and the student account is pending activation, automatically create and email an invitation',
  })
  @IsOptional()
  @IsBoolean()
  sendInvitationIfPending?: boolean;
}

export class AssignSecondaryCuratorDto {
  @ApiProperty({ description: 'CuratorProfile UUID to assign as Secondary (read-only/advisory) Curator' })
  @IsUUID()
  curatorId!: string;
}

export class UnassignCuratorDto {
  @ApiPropertyOptional({ example: 'Advisory period completed' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
