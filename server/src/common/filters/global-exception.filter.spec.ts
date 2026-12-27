import {
  ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  MEETING_SUMMARY_MAX_LENGTH,
  SaveMeetingNotesDto,
} from '../../modules/meetings/dto/meetings.dto';
import { GlobalExceptionFilter } from './global-exception.filter';

function createMockHost(method = 'PATCH', url = '/api/v1/meetings/123/notes') {
  const statusFn = jest.fn();
  const jsonFn = jest.fn();
  statusFn.mockReturnValue({ json: jsonFn });

  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status: statusFn }),
      getRequest: () => ({ method, url }),
    }),
  } as unknown as ArgumentsHost;

  return { host, statusFn, jsonFn };
}

describe('SaveMeetingNotesDto & GlobalExceptionFilter', () => {
  const filter = new GlobalExceptionFilter();

  it('accepts meetingSummary up to 20,000 characters and rejects 20,001 characters', async () => {
    expect(MEETING_SUMMARY_MAX_LENGTH).toBe(20000);

    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    });

    // Exact full payload shape sent by MeetingDetailsModal, including Cyrillic + CRLF line breaks
    const fullValidPayload = {
      meetingSummary: `${'Привет мир!\r\n'.repeat(1600)}${'а'.repeat(800)}`, // 19,200 + 800 = 20,000 after CRLF -> LF
      topicsDiscussed: 'SAT & essays',
      studentProgress: '',
      problemsOrQuestions: '',
      additionalComments: '',
      internalStaffNotes: '',
      publish: false,
    };
    const transformed = (await pipe.transform(fullValidPayload, {
      type: 'body',
      metatype: SaveMeetingNotesDto,
    })) as SaveMeetingNotesDto;
    expect(transformed.meetingSummary?.length).toBe(20000);

    const validDto = plainToInstance(SaveMeetingNotesDto, {
      meetingSummary: 'a'.repeat(20000),
    });
    const validErrors = await validate(validDto);
    expect(validErrors).toHaveLength(0);

    const invalidDto = plainToInstance(SaveMeetingNotesDto, {
      meetingSummary: 'a'.repeat(20001),
    });
    const invalidErrors = await validate(invalidDto);
    expect(invalidErrors.length).toBeGreaterThan(0);

    const rawMessages = invalidErrors.flatMap((err) =>
      Object.values(err.constraints ?? {}),
    );
    const { host, statusFn, jsonFn } = createMockHost();
    filter.catch(new BadRequestException(rawMessages), host);

    expect(statusFn).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    const body = jsonFn.mock.calls[0][0];
    expect(body.error).toBe('VALIDATION_ERROR');
    expect(body.message).toBe('Meeting Summary must be at most 20,000 characters.');
    expect(String(body.message)).not.toContain('meetingSummary');
  });

  it('humanizes class-validator field and whitelist messages', () => {
    const { host, statusFn, jsonFn } = createMockHost();
    filter.catch(
      new BadRequestException([
        'property unknownField should not exist',
        'email must be an email',
        'durationMinutes must not be greater than 240',
      ]),
      host,
    );

    expect(statusFn).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    const body = jsonFn.mock.calls[0][0];
    expect(body.error).toBe('VALIDATION_ERROR');
    expect(body.message).toEqual([
      'Unsupported field "Unknown Field" was included in the request.',
      'Please enter a valid email address.',
      'Meeting Duration must be no greater than 240.',
    ]);
  });

  it('replaces raw technical Express/Nest messages with friendly messages', () => {
    const cases = [
      {
        err: new NotFoundException('Cannot POST /api/v1/meetings/unknown'),
        expectedStatus: HttpStatus.NOT_FOUND,
        expectedMessage: 'The requested item was not found.',
      },
      {
        err: new ForbiddenException('Forbidden resource'),
        expectedStatus: HttpStatus.FORBIDDEN,
        expectedMessage: 'You do not have permission to perform this action.',
      },
      {
        err: new InternalServerErrorException('TypeError: Cannot read properties of undefined'),
        expectedStatus: HttpStatus.INTERNAL_SERVER_ERROR,
        expectedMessage: 'Something went wrong on the server. Please try again later.',
      },
    ];

    for (const c of cases) {
      const { host, statusFn, jsonFn } = createMockHost();
      filter.catch(c.err, host);
      expect(statusFn).toHaveBeenCalledWith(c.expectedStatus);
      expect(jsonFn.mock.calls[0][0].message).toBe(c.expectedMessage);
    }
  });

  it('handles body-parser payload too large and invalid JSON errors gracefully', () => {
    const tooLarge = { type: 'entity.too.large', status: 413, message: 'request entity too large' };
    const { host: h1, statusFn: s1, jsonFn: j1 } = createMockHost();
    filter.catch(tooLarge, h1);
    expect(s1).toHaveBeenCalledWith(HttpStatus.PAYLOAD_TOO_LARGE);
    expect(j1.mock.calls[0][0].error).toBe('PAYLOAD_TOO_LARGE');
    expect(j1.mock.calls[0][0].message).toContain('too large');

    const badJson = { type: 'entity.parse.failed', status: 400, message: 'Unexpected token } in JSON' };
    const { host: h2, statusFn: s2, jsonFn: j2 } = createMockHost();
    filter.catch(badJson, h2);
    expect(s2).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(j2.mock.calls[0][0].error).toBe('INVALID_JSON');
    expect(j2.mock.calls[0][0].message).not.toContain('Unexpected token');
  });

  it('handles Prisma errors and unhandled JS errors without leaking internals', () => {
    const prismaTooLong = new Prisma.PrismaClientKnownRequestError(
      'The provided value for the column is too long',
      { code: 'P2000', clientVersion: '6.16.0' },
    );
    const { host: h1, statusFn: s1, jsonFn: j1 } = createMockHost();
    filter.catch(prismaTooLong, h1);
    expect(s1).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(j1.mock.calls[0][0].error).toBe('VALUE_TOO_LONG');

    const prismaDown = new Prisma.PrismaClientKnownRequestError(
      'Can\'t reach database server at localhost:5432',
      { code: 'P1001', clientVersion: '6.16.0' },
    );
    const { host: h2, statusFn: s2, jsonFn: j2 } = createMockHost();
    filter.catch(prismaDown, h2);
    expect(s2).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(j2.mock.calls[0][0].error).toBe('DATABASE_UNAVAILABLE');
    expect(j2.mock.calls[0][0].message).not.toContain('localhost:5432');

    const { host: h3, statusFn: s3, jsonFn: j3 } = createMockHost();
    filter.catch(new TypeError('Cannot read properties of null (reading "id")'), h3);
    expect(s3).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(j3.mock.calls[0][0].message).toBe(
      'Something went wrong on the server. Please try again later.',
    );
  });

  it('preserves meaningful domain error messages and extra payloads', () => {
    const { host, statusFn, jsonFn } = createMockHost();
    filter.catch(
      new BadRequestException({
        message: 'Please write at least one meeting note field before publishing to the student.',
        slot: { id: 'slot-1' },
      }),
      host,
    );

    expect(statusFn).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    const body = jsonFn.mock.calls[0][0];
    expect(body.message).toBe(
      'Please write at least one meeting note field before publishing to the student.',
    );
    expect(body.slot).toEqual({ id: 'slot-1' });
  });
});
