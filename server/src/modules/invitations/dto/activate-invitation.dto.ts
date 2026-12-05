import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ActivateInvitationDto {
  @ApiProperty({ description: 'Single-use secure invitation token received by email' })
  @IsString()
  @IsNotEmpty()
  @MinLength(20)
  @MaxLength(256)
  token!: string;

  @ApiProperty({
    description: 'New account password (min 10 chars, must contain uppercase, lowercase, and a number)',
    example: 'StudentSecure123!',
  })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message:
      'Password must contain at least one uppercase letter, one lowercase letter, and one number.',
  })
  password!: string;
}
