import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class VerifyInvitationQueryDto {
  @ApiProperty({ description: 'Invitation token to validate' })
  @IsString()
  @IsNotEmpty()
  @MinLength(20)
  @MaxLength(256)
  token!: string;
}
