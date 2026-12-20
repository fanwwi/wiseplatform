import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CuratorStatus, MentorStatus, UserRole } from '@prisma/client';
import { ALLOW_PENDING_CURATOR_KEY } from '../decorators/allow-pending-curator.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();

    if (!request.user) {
      throw new ForbiddenException('Authentication is required.');
    }

    if (!requiredRoles.includes(request.user.role)) {
      throw new ForbiddenException(
        `Access denied. Required role: ${requiredRoles.join(' or ')}.`,
      );
    }

    if (
      (request.user.role === UserRole.CURATOR &&
        request.user.curatorStatus === CuratorStatus.PENDING) ||
      (request.user.role === UserRole.MENTOR &&
        request.user.mentorStatus === MentorStatus.PENDING)
    ) {
      const allowPending = this.reflector.getAllAndOverride<boolean>(
        ALLOW_PENDING_CURATOR_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (!allowPending) {
        throw new ForbiddenException(
          request.user.role === UserRole.MENTOR
            ? 'Mentor profile activation is required before accessing platform features.'
            : 'Curator profile activation is required before accessing platform features.',
        );
      }
    }

    return true;
  }
}
