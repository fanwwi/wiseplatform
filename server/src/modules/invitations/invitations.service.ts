import {
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CuratorAssignmentRole,
  InvitationStatus,
  StudentStatus,
} from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { MailService } from '../../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { ActivateInvitationDto } from './dto/activate-invitation.dto';

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
    private readonly mailService: MailService,
    private readonly ownershipService: OwnershipService,
  ) {}

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private buildActivationUrl(rawToken: string): string {
    const base = this.configService.get<string>(
      'INVITATION_ACTIVATION_URL_BASE',
      'http://localhost:3000/activate',
    );
    const separator = base.includes('?') ? '&' : '?';
    return `${base}${separator}token=${encodeURIComponent(rawToken)}`;
  }

  async createAndSendInvitation(
    actor: AuthenticatedUser,
    studentId: string,
    expiresInHours?: number,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, false);
    const ttlHours =
      expiresInHours ??
      this.configService.get<number>('INVITATION_EXPIRES_IN_HOURS', 72);

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlHours * 60 * 60 * 1000);

    const { invitation, studentName, curatorName } =
      await this.prisma.$transaction(async (tx) => {
        const student = await tx.studentProfile.findUnique({
          where: { id: studentId },
          include: {
            user: {
              select: {
                id: true,
                email: true,
                fullName: true,
                isActive: true,
                passwordHash: true,
                archivedAt: true,
              },
            },
            curatorAssignments: {
              where: {
                isActive: true,
                assignmentRole: CuratorAssignmentRole.PRIMARY,
              },
              include: {
                curator: {
                  include: {
                    user: { select: { fullName: true } },
                  },
                },
              },
              take: 1,
            },
          },
        });

        if (!student) {
          throw new NotFoundException(`Student "${studentId}" not found.`);
        }

        if (
          student.archivedAt ||
          student.status === StudentStatus.ARCHIVED ||
          student.user.archivedAt
        ) {
          throw new BadRequestException(
            'Cannot send an invitation to an archived student.',
          );
        }

        if (student.user.isActive && student.user.passwordHash) {
          throw new ConflictException(
            'This student account is already active.',
          );
        }

        const primaryAssignment = student.curatorAssignments[0];
        if (!primaryAssignment) {
          throw new BadRequestException(
            'A Primary Curator must be assigned before sending a student invitation.',
          );
        }

        await tx.studentInvitation.updateMany({
          where: {
            studentId: student.id,
            status: InvitationStatus.PENDING,
          },
          data: {
            status: InvitationStatus.REVOKED,
            revokedAt: now,
            revokedReason: 'SUPERSEDED_BY_NEW_INVITATION',
          },
        });

        const created = await tx.studentInvitation.create({
          data: {
            studentId: student.id,
            userId: student.user.id,
            invitedById: actor.id,
            email: student.user.email,
            tokenHash,
            status: InvitationStatus.PENDING,
            expiresAt,
            sentAt: now,
          },
          select: {
            id: true,
            studentId: true,
            email: true,
            status: true,
            expiresAt: true,
            sentAt: true,
            createdAt: true,
          },
        });

        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            studentId: student.id,
            curatorId: primaryAssignment.curatorId,
            category: 'auth',
            actionType: 'STUDENT_INVITATION_SENT',
            actionDescription: `${actor.fullName} issued an activation invitation for ${student.user.fullName}`,
            entityType: 'student_invitation',
            entityId: created.id,
          },
        });

        return {
          invitation: created,
          studentName: student.user.fullName,
          curatorName: primaryAssignment.curator.user.fullName,
        };
      });

    const activationUrl = this.buildActivationUrl(rawToken);
    const mailReceipt = await this.mailService.sendStudentInvitationEmail({
      to: invitation.email,
      studentName,
      curatorName,
      activationUrl,
      expiresAt,
    });

    return {
      ...invitation,
      mailDelivery: mailReceipt,
    };
  }

  async listForStudent(studentId: string, actor?: AuthenticatedUser) {
    if (actor) {
      await this.ownershipService.assertCanReadStudent(actor, studentId);
    }
    const exists = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      select: { id: true },
    });
    if (!exists) {
      throw new NotFoundException(`Student "${studentId}" not found.`);
    }

    return this.prisma.studentInvitation.findMany({
      where: { studentId },
      select: {
        id: true,
        studentId: true,
        email: true,
        status: true,
        expiresAt: true,
        sentAt: true,
        acceptedAt: true,
        revokedAt: true,
        revokedReason: true,
        createdAt: true,
        invitedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async verifyToken(rawToken: string) {
    const tokenHash = this.hashToken(rawToken);
    const invitation = await this.prisma.studentInvitation.findUnique({
      where: { tokenHash },
      include: {
        user: { select: { email: true, fullName: true, archivedAt: true } },
        student: { select: { status: true, archivedAt: true } },
      },
    });

    if (!invitation) {
      throw new BadRequestException('Invalid invitation token.');
    }

    if (invitation.status === InvitationStatus.ACCEPTED) {
      throw new BadRequestException('Invitation token has already been used.');
    }

    if (invitation.status === InvitationStatus.REVOKED) {
      throw new BadRequestException('Invitation token has been revoked.');
    }

    if (
      invitation.student.archivedAt ||
      invitation.student.status === StudentStatus.ARCHIVED ||
      invitation.user.archivedAt
    ) {
      throw new BadRequestException('Associated student account is archived.');
    }

    const now = new Date();
    if (
      invitation.status === InvitationStatus.EXPIRED ||
      invitation.expiresAt <= now
    ) {
      if (invitation.status === InvitationStatus.PENDING) {
        await this.prisma.studentInvitation.update({
          where: { id: invitation.id },
          data: { status: InvitationStatus.EXPIRED },
        });
      }
      throw new GoneException('Invitation token has expired.');
    }

    return {
      valid: true,
      email: invitation.user.email,
      fullName: invitation.user.fullName,
      expiresAt: invitation.expiresAt,
    };
  }

  async activateAccount(
    dto: ActivateInvitationDto,
    meta: { ipAddress?: string },
  ) {
    const tokenHash = this.hashToken(dto.token);
    const now = new Date();
    const passwordHash = await this.authService.hashPassword(dto.password);

    return this.prisma.$transaction(async (tx) => {
      const invitation = await tx.studentInvitation.findUnique({
        where: { tokenHash },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              fullName: true,
              role: true,
              archivedAt: true,
            },
          },
          student: {
            select: {
              id: true,
              status: true,
              archivedAt: true,
            },
          },
        },
      });

      if (!invitation) {
        throw new BadRequestException('Invalid invitation token.');
      }

      if (invitation.status === InvitationStatus.ACCEPTED) {
        throw new BadRequestException('Invitation token has already been used.');
      }

      if (invitation.status === InvitationStatus.REVOKED) {
        throw new BadRequestException('Invitation token has been revoked.');
      }

      if (
        invitation.status === InvitationStatus.EXPIRED ||
        invitation.expiresAt <= now
      ) {
        if (invitation.status === InvitationStatus.PENDING) {
          // Persist EXPIRED outside the rolled-back transaction
          void this.prisma.studentInvitation
            .update({
              where: { id: invitation.id },
              data: { status: InvitationStatus.EXPIRED },
            })
            .catch(() => undefined);
        }
        throw new GoneException('Invitation token has expired.');
      }

      if (
        invitation.student.archivedAt ||
        invitation.student.status === StudentStatus.ARCHIVED ||
        invitation.user.archivedAt
      ) {
        throw new BadRequestException('Associated student account is archived.');
      }

      // Atomic conditional state transition prevents concurrent double-activation
      const claimed = await tx.studentInvitation.updateMany({
        where: {
          id: invitation.id,
          status: InvitationStatus.PENDING,
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedAt: now,
        },
      });

      if (claimed.count !== 1) {
        throw new BadRequestException('Invitation token is no longer valid.');
      }

      const updatedUser = await tx.user.update({
        where: { id: invitation.user.id },
        data: {
          passwordHash,
          encryptedGeneratedPassword: null,
          isActive: true,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: updatedUser.id,
          studentId: invitation.student.id,
          category: 'auth',
          actionType: 'STUDENT_ACCOUNT_ACTIVATED',
          actionDescription: `${updatedUser.fullName} activated their student account`,
          entityType: 'student_invitation',
          entityId: invitation.id,
          ipAddress: meta.ipAddress,
        },
      });

      return {
        activated: true,
        user: {
          ...updatedUser,
          studentProfileId: invitation.student.id,
        },
      };
    });
  }
}
