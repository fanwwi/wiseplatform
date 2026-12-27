import {
  NotificationEventType,
  NotificationRecipientScope,
  UserRole,
} from '@prisma/client';
import { NotificationsService } from './notifications.service';

describe('NotificationsService.createBroadcast — Role-Specific Default Target Href', () => {
  const buildService = () => {
    const dispatched: any[] = [];
    const prismaMock: any = {
      mentorProfile: {
        findMany: jest.fn().mockResolvedValue([{ userId: 'u-mentor-1' }]),
      },
      curatorProfile: {
        findMany: jest.fn().mockResolvedValue([{ userId: 'u-curator-1' }]),
      },
      studentProfile: {
        findMany: jest.fn().mockResolvedValue([{ userId: 'u-student-1' }]),
      },
      notificationBroadcast: {
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'bc-1',
          ...data,
        })),
      },
      activityLog: {
        create: jest.fn().mockResolvedValue({ id: 'log-1' }),
      },
    };

    const service = new NotificationsService(
      prismaMock,
      {} as any,
      {} as any,
      { get: jest.fn() } as any,
      {} as any,
    );

    jest
      .spyOn(service, 'dispatch')
      .mockImplementation(async (params: any) => {
        dispatched.push(params);
        return null;
      });

    return { service, dispatched };
  };

  const adminActor: any = {
    id: 'u-admin',
    role: UserRole.ADMIN,
    fullName: 'Admin User',
    curatorProfileId: null,
  };

  it('routes ALL_MENTORS broadcasts to /mentor/notifications (not /student/notifications)', async () => {
    const { service, dispatched } = buildService();
    await service.createBroadcast(adminActor, {
      title: 'Mentor Sync',
      message: 'Weekly mentor update',
      recipientScope: NotificationRecipientScope.ALL_MENTORS,
    });

    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].recipientUserId).toBe('u-mentor-1');
    expect(dispatched[0].targetHref).toBe('/mentor/notifications');
  });

  it('routes ALL_CURATORS broadcasts to /curator/notifications and ALL_STUDENTS to /student/notifications', async () => {
    const { service, dispatched } = buildService();
    await service.createBroadcast(adminActor, {
      title: 'Curator Sync',
      message: 'Weekly curator update',
      recipientScope: NotificationRecipientScope.ALL_CURATORS,
    });
    await service.createBroadcast(adminActor, {
      title: 'Student Sync',
      message: 'Weekly student update',
      recipientScope: NotificationRecipientScope.ALL_STUDENTS,
    });

    expect(dispatched[0].targetHref).toBe('/curator/notifications');
    expect(dispatched[1].targetHref).toBe('/student/notifications');
  });

  it('sends direct staff reminders to selected curators and mentors via sendStaffReminder', async () => {
    const { service, dispatched } = buildService();
    const prismaMock = (service as any).prisma;
    prismaMock.curatorProfile.findMany.mockResolvedValueOnce([
      { id: '11111111-1111-4111-8111-111111111111', userId: 'u-curator-selected' },
    ]);
    prismaMock.mentorProfile.findMany.mockResolvedValueOnce([
      { id: '22222222-2222-4222-8222-222222222222', userId: 'u-mentor-selected' },
    ]);

    const res = await service.sendStaffReminder(adminActor, {
      title: 'Reminder: Check in with Amina',
      message: 'No work recorded in 3 days',
      curatorIds: ['11111111-1111-4111-8111-111111111111'],
      mentorIds: ['22222222-2222-4222-8222-222222222222'],
      studentId: '33333333-3333-4333-8333-333333333333',
    });

    expect(res).toEqual({
      deliveredCount: 2,
      curatorCount: 1,
      mentorCount: 1,
    });
    expect(dispatched).toHaveLength(2);
    expect(dispatched[0]).toMatchObject({
      recipientUserId: 'u-curator-selected',
      eventType: NotificationEventType.STUDENT_INACTIVITY_REMINDER,
      targetHref: '/curator/students/33333333-3333-4333-8333-333333333333',
    });
    expect(dispatched[1]).toMatchObject({
      recipientUserId: 'u-mentor-selected',
      eventType: NotificationEventType.STUDENT_INACTIVITY_REMINDER,
      targetHref: '/mentor/students/33333333-3333-4333-8333-333333333333',
    });
  });
});
