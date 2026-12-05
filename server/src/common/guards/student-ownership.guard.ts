import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  STUDENT_ACCESS_MODE_KEY,
  STUDENT_PARAM_KEY,
  StudentAccessMode,
} from '../decorators/student-scope.decorator';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { OwnershipService } from '../services/ownership.service';

@Injectable()
export class StudentOwnershipGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly ownershipService: OwnershipService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const paramName =
      this.reflector.getAllAndOverride<string>(STUDENT_PARAM_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || 'studentId';

    const mode =
      this.reflector.getAllAndOverride<StudentAccessMode>(
        STUDENT_ACCESS_MODE_KEY,
        [context.getHandler(), context.getClass()],
      ) || 'read';

    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      params?: Record<string, string | undefined>;
    }>();

    if (!request.user) {
      return false;
    }

    const studentId = request.params?.[paramName];
    if (!studentId) {
      throw new BadRequestException(
        `Missing required student route parameter: "${paramName}".`,
      );
    }

    switch (mode) {
      case 'write':
        await this.ownershipService.assertCanWriteStudent(
          request.user,
          studentId,
          false,
        );
        break;
      case 'write-or-self':
        await this.ownershipService.assertCanWriteStudent(
          request.user,
          studentId,
          true,
        );
        break;
      case 'staff-read':
        await this.ownershipService.assertCanAccessStaffOnlyStudentData(
          request.user,
          studentId,
          false,
        );
        break;
      case 'staff-write':
        await this.ownershipService.assertCanAccessStaffOnlyStudentData(
          request.user,
          studentId,
          true,
        );
        break;
      case 'read':
      default:
        await this.ownershipService.assertCanReadStudent(
          request.user,
          studentId,
        );
        break;
    }

    return true;
  }
}
