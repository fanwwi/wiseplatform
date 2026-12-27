import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import {
  getDefaultFriendlyMessageForStatus,
  sanitizeHttpErrorMessage,
} from '../utils/error-message.util';

interface BodyParserOrMulterError {
  status?: number;
  statusCode?: number;
  type?: string;
  code?: string;
  name?: string;
  message?: string;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = getDefaultFriendlyMessageForStatus(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let extraPayload: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        errorCode = HttpStatus[status] || 'HTTP_EXCEPTION';
        message = sanitizeHttpErrorMessage(status, exceptionResponse);
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resObj = exceptionResponse as Record<string, unknown>;
        const rawMessage = (resObj.message as string | string[] | undefined) ?? exception.message;
        const isValidationError =
          status === HttpStatus.BAD_REQUEST && Array.isArray(resObj.message);

        errorCode =
          typeof resObj.code === 'string'
            ? resObj.code
            : isValidationError
              ? 'VALIDATION_ERROR'
              : typeof resObj.error === 'string'
                ? resObj.error
                : HttpStatus[status] || 'HTTP_EXCEPTION';

        message = sanitizeHttpErrorMessage(status, rawMessage, isValidationError);

        const extra: Record<string, unknown> = {};
        if (Array.isArray(resObj.affectedMeetings)) {
          extra.affectedMeetings = resObj.affectedMeetings;
        }
        if (resObj.meeting && typeof resObj.meeting === 'object') {
          extra.meeting = resObj.meeting;
        }
        if (resObj.slot && typeof resObj.slot === 'object') {
          extra.slot = resObj.slot;
        }
        if (Object.keys(extra).length > 0) {
          extraPayload = extra;
        }
      } else {
        errorCode = HttpStatus[status] || 'HTTP_EXCEPTION';
        message = getDefaultFriendlyMessageForStatus(status);
      }

      if (status >= 500) {
        this.logger.error(
          `HTTP ${status} exception on ${request.method} ${request.url}`,
          exception instanceof Error ? exception.stack : String(exception),
        );
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2000':
          status = HttpStatus.BAD_REQUEST;
          errorCode = 'VALUE_TOO_LONG';
          message =
            'One of the entered values is too long. Please shorten it and try again.';
          break;
        case 'P2002':
          status = HttpStatus.CONFLICT;
          errorCode = 'UNIQUE_CONSTRAINT_VIOLATION';
          message = 'A record with the provided unique value already exists.';
          break;
        case 'P2003':
          status = HttpStatus.BAD_REQUEST;
          errorCode = 'FOREIGN_KEY_VIOLATION';
          message =
            'This item is linked to another record and cannot be changed or removed.';
          break;
        case 'P2025':
          status = HttpStatus.NOT_FOUND;
          errorCode = 'RECORD_NOT_FOUND';
          message = 'The requested item was not found.';
          break;
        case 'P2023':
          status = HttpStatus.BAD_REQUEST;
          errorCode = 'INVALID_IDENTIFIER';
          message = 'The requested item link or identifier is invalid.';
          break;
        case 'P1001':
        case 'P1002':
        case 'P1008':
        case 'P2024':
          status = HttpStatus.SERVICE_UNAVAILABLE;
          errorCode = 'DATABASE_UNAVAILABLE';
          message = getDefaultFriendlyMessageForStatus(
            HttpStatus.SERVICE_UNAVAILABLE,
          );
          this.logger.error(
            `Database connectivity error (${exception.code}) on ${request.method} ${request.url}`,
            exception.stack,
          );
          break;
        default:
          status = HttpStatus.BAD_REQUEST;
          errorCode = 'DATABASE_ERROR';
          message = 'Could not save or process the data. Please try again.';
          this.logger.warn(
            `Prisma error ${exception.code} on ${request.method} ${request.url}: ${exception.message}`,
          );
      }
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      errorCode = 'DATABASE_VALIDATION_ERROR';
      message =
        'Some submitted fields have an invalid format. Please check the form and try again.';
    } else if (
      exception instanceof Prisma.PrismaClientInitializationError ||
      exception instanceof Prisma.PrismaClientRustPanicError
    ) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      errorCode = 'DATABASE_UNAVAILABLE';
      message = getDefaultFriendlyMessageForStatus(
        HttpStatus.SERVICE_UNAVAILABLE,
      );
      this.logger.error(
        `Prisma engine failure on ${request.method} ${request.url}`,
        exception.stack,
      );
    } else if (this.isBodyParserOrMulterError(exception)) {
      const err = exception as BodyParserOrMulterError;
      if (
        err.type === 'entity.too.large' ||
        err.code === 'LIMIT_FILE_SIZE' ||
        err.status === HttpStatus.PAYLOAD_TOO_LARGE ||
        err.statusCode === HttpStatus.PAYLOAD_TOO_LARGE
      ) {
        status = HttpStatus.PAYLOAD_TOO_LARGE;
        errorCode = 'PAYLOAD_TOO_LARGE';
        message = getDefaultFriendlyMessageForStatus(
          HttpStatus.PAYLOAD_TOO_LARGE,
        );
      } else if (err.type === 'entity.parse.failed') {
        status = HttpStatus.BAD_REQUEST;
        errorCode = 'INVALID_JSON';
        message =
          'Invalid request format. Please refresh the page and try again.';
      } else if (
        err.code === 'LIMIT_FILE_COUNT' ||
        err.code === 'LIMIT_UNEXPECTED_FILE'
      ) {
        status = HttpStatus.BAD_REQUEST;
        errorCode = 'FILE_UPLOAD_ERROR';
        message =
          'Unable to upload the selected file. Please check the file and try again.';
      } else {
        status = HttpStatus.BAD_REQUEST;
        errorCode = 'BAD_REQUEST';
        message = getDefaultFriendlyMessageForStatus(HttpStatus.BAD_REQUEST);
      }
    } else {
      this.logger.error(
        `Unhandled exception on ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json({
      statusCode: status,
      error: errorCode,
      message,
      ...(extraPayload ?? {}),
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }

  private isBodyParserOrMulterError(exception: unknown): boolean {
    if (!exception || typeof exception !== 'object') return false;
    const err = exception as BodyParserOrMulterError;
    if (
      err.type === 'entity.too.large' ||
      err.type === 'entity.parse.failed' ||
      err.name === 'MulterError'
    ) {
      return true;
    }
    if (
      typeof err.code === 'string' &&
      (err.code === 'LIMIT_FILE_SIZE' ||
        err.code === 'LIMIT_FILE_COUNT' ||
        err.code === 'LIMIT_UNEXPECTED_FILE')
    ) {
      return true;
    }
    return false;
  }
}
