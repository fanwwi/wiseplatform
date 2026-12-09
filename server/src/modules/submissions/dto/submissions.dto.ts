import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsSafeHttpUrl } from '../../../common/validators/safe-url.validator';
import { MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES } from '../../documents/dto/documents.dto';

export class SubmissionAttachmentInputDto {
  @ApiProperty({ maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @ApiProperty({ maxLength: 120, example: 'application/pdf' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  mimeType!: string;

  @ApiProperty({ minimum: 0, maximum: MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES })
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(0)
  @Max(MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES)
  fileSizeBytes!: number;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  storageKey?: string;
}

export class CreateSubmissionDto {
  @ApiPropertyOptional({ maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  textContent?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsSafeHttpUrl()
  @MaxLength(1000)
  externalLink?: string;

  @ApiPropertyOptional({
    description: 'Structured JSON response payload (e.g., prompt answers, word count, checklist)',
    type: 'object',
    additionalProperties: true,
  })
  @IsOptional()
  @IsObject()
  structuredResponse?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: [String],
    description: 'Existing student Document IDs to attach to this submission attempt',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  documentIds?: string[];

  @ApiPropertyOptional({ type: [SubmissionAttachmentInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SubmissionAttachmentInputDto)
  attachments?: SubmissionAttachmentInputDto[];
}
