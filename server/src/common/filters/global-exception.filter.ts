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

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let extraPayload: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        errorCode = HttpStatus[status] || 'HTTP_EXCEPTION';
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resObj = exceptionResponse as Record<string, unknown>;
        message = (resObj.message as string | string[]) || exception.message;
        errorCode =
          typeof resObj.code === 'string'
            ? resObj.code
            : typeof resObj.error === 'string'
              ? resObj.error
              : HttpStatus[status] || 'HTTP_EXCEPTION';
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
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002':
          status = HttpStatus.CONFLICT;
          errorCode = 'UNIQUE_CONSTRAINT_VIOLATION';
          message = 'A record with the provided unique value already exists.';
          break;
        case 'P2003':
          status = HttpStatus.BAD_REQUEST;
          errorCode = 'FOREIGN_KEY_VIOLATION';
          message = 'Referenced entity does not exist or cannot be removed.';
          break;
        case 'P2025':
          status = HttpStatus.NOT_FOUND;
          errorCode = 'RECORD_NOT_FOUND';
          message = 'The requested resource was not found.';
          break;
        case 'P2023':
          status = HttpStatus.BAD_REQUEST;
          errorCode = 'INVALID_IDENTIFIER';
          message = 'Invalid identifier format provided.';
          break;
        default:
          status = HttpStatus.BAD_REQUEST;
          errorCode = `DATABASE_ERROR_${exception.code}`;
          message = 'Database request failed.';
      }
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      errorCode = 'DATABASE_VALIDATION_ERROR';
      message = 'Invalid database query parameters.';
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
}
