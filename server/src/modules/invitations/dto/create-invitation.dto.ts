import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class CreateStudentInvitationDto {
  @ApiPropertyOptional({
    description: 'Override invitation expiration window in hours (default from env: 72h)',
    minimum: 1,
    maximum: 720,
    example: 72,
  })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  @Max(720)
  expiresInHours?: number;
}
