'use strict';

require('dotenv/config');
const {
  AdmissionCycleStatus,
  DigestFrequency,
  PrismaClient,
  SupportedLocale,
  UserRole,
} = require('@prisma/client');
const argon2 = require('argon2');

const prisma = new PrismaClient();

function deriveInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AD';
  return parts
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

async function seedAdminAndDefaults() {
  const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';
  const adminName = (process.env.INITIAL_ADMIN_NAME || 'Platform Administrator').trim();

  // Check and hash outside the DB transaction so Argon2 + network latency never exceed transaction timeout
  const precheckAdmins = await prisma.user.findMany({
    where: { role: UserRole.ADMIN },
    select: { id: true, email: true },
  });

  let preparedPasswordHash = null;
  if (precheckAdmins.length === 0) {
    if (!adminEmail || !adminPassword) {
      throw new Error(
        'INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD must be configured in the environment before running the seed script.',
      );
    }
    if (adminPassword.length < 12) {
      throw new Error(
        'INITIAL_ADMIN_PASSWORD must be at least 12 characters long for security.',
      );
    }
    preparedPasswordHash = await argon2.hash(adminPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
  }

  await prisma.$transaction(
    async (tx) => {
      const existingAdmins = await tx.user.findMany({
        where: { role: UserRole.ADMIN },
        select: { id: true, email: true },
      });

      if (existingAdmins.length > 1) {
        throw new Error(
          `Invariant violation: found ${existingAdmins.length} ADMIN accounts. WISE allows exactly one Admin account.`,
        );
      }

      let adminId;

      if (existingAdmins.length === 1) {
        adminId = existingAdmins[0].id;
        console.log(
          `[Seed] Admin account already exists (${existingAdmins[0].email}). Skipping creation.`,
        );
      } else {
        const createdAdmin = await tx.user.create({
          data: {
            email: adminEmail,
            passwordHash: preparedPasswordHash,
            role: UserRole.ADMIN,
            fullName: adminName,
            initials: deriveInitials(adminName),
            locale: SupportedLocale.EN,
            timezone: process.env.APP_TIMEZONE || 'UTC',
            isActive: true,
            notificationPreference: {
              create: {
                newSubmissions: true,
                overdueAlerts: true,
                deadlineReminders: true,
                goalReviewRequests: true,
                assignmentUpdates: true,
                feedbackAlerts: true,
                digestFrequency: DigestFrequency.DAILY,
                emailEnabled: true,
                inAppEnabled: true,
              },
            },
          },
        });

        adminId = createdAdmin.id;
        console.log(`[Seed] Created initial Admin account: ${createdAdmin.email}`);
      }

      const defaultAssignmentCategories = [
        'Essay Writing',
        'University Research',
        'Test Preparation',
        'Financial Aid',
        'Application Prep',
        'Documents',
        'Portfolio',
      ];

      await tx.assignmentCategory.createMany({
        data: defaultAssignmentCategories.map((name) => ({ name })),
        skipDuplicates: true,
      });

      const defaultResourceCategories = [
        'Applications',
        'Tests & Exams',
        'Essays',
        'Financial Aid',
        'Guides',
      ];

      await tx.resourceCategory.createMany({
        data: defaultResourceCategories.map((name) => ({ name })),
        skipDuplicates: true,
      });

      const defaultRequestCategories = [
        {
          nameEn: 'University Applications',
          nameRu: 'Подача в университеты',
          description: 'Questions and reviews related to university applications and college lists.',
          descriptionRu: 'Вопросы и проверки по заявкам в университеты и списку вузов.',
          color: '#2563eb',
          sortOrder: 1,
          isActive: true,
        },
        {
          nameEn: 'Documents',
          nameRu: 'Документы',
          description: 'Transcripts, essays, recommendation letters, and official document checks.',
          descriptionRu: 'Транскрипты, эссе, рекомендации и проверка документов.',
          color: '#0891b2',
          sortOrder: 2,
          isActive: true,
        },
        {
          nameEn: 'Academic Support',
          nameRu: 'Академическая поддержка',
          description: 'GPA planning, course selection, and academic counseling.',
          descriptionRu: 'Планирование GPA, выбор предметов и академические вопросы.',
          color: '#7c3aed',
          sortOrder: 3,
          isActive: true,
        },
        {
          nameEn: 'Test Preparation',
          nameRu: 'Подготовка к тестам',
          description: 'SAT, ACT, IELTS, TOEFL, and standardized test strategy.',
          descriptionRu: 'Подготовка к SAT, ACT, IELTS, TOEFL и другим экзаменам.',
          color: '#059669',
          sortOrder: 4,
          isActive: true,
        },
        {
          nameEn: 'Technical Issues',
          nameRu: 'Технические вопросы',
          description: 'Platform access, links, or technical troubleshooting.',
          descriptionRu: 'Вопросы доступа к платформе, ссылкам и техническая помощь.',
          color: '#dc2626',
          sortOrder: 5,
          isActive: true,
        },
        {
          nameEn: 'Financial Aid',
          nameRu: 'Финансовая помощь',
          description: 'Scholarships, CSS Profile, FAFSA, and financial aid forms.',
          descriptionRu: 'Стипендии, гранты, CSS Profile и финансовая помощь.',
          color: '#d97706',
          sortOrder: 6,
          isActive: true,
        },
        {
          nameEn: 'General Questions',
          nameRu: 'Общие вопросы',
          description: 'General advising requests, deadlines, and other inquiries.',
          descriptionRu: 'Общие вопросы куратору или ментору, дедлайны и прочие обращения.',
          color: '#475569',
          sortOrder: 7,
          isActive: true,
        },
      ];

      await tx.studentRequestCategory.createMany({
        data: defaultRequestCategories,
        skipDuplicates: true,
      });

      const defaultCycle = await tx.admissionCycle.upsert({
        where: { name: '2026-2027' },
        update: { status: AdmissionCycleStatus.ACTIVE },
        create: {
          name: '2026-2027',
          status: AdmissionCycleStatus.ACTIVE,
          deadlineAt: new Date('2027-01-15T23:59:59.000Z'),
        },
      });
      await tx.admissionCycle.createMany({
        data: [
          {
            name: '2027-2028',
            status: AdmissionCycleStatus.ACTIVE,
            deadlineAt: new Date('2028-01-15T23:59:59.000Z'),
          },
          {
            name: '2028-2029',
            status: AdmissionCycleStatus.ACTIVE,
            deadlineAt: new Date('2029-01-15T23:59:59.000Z'),
          },
        ],
        skipDuplicates: true,
      });

      await tx.systemSetting.upsert({
        where: { id: 'default' },
        update: {},
        create: {
          id: 'default',
          platformName: 'WISE Admissions Platform',
          defaultCycleId: defaultCycle.id,
          defaultTimezone: process.env.APP_TIMEZONE || 'UTC',
          autoDeadlineReminders: true,
          deadlineReminderDaysBefore: 3,
          escalateOverdueTasks: true,
          allowStudentSelfArchive: false,
          requireCuratorApproval: true,
          notifyOnSubmission: true,
          digestFrequency: DigestFrequency.DAILY,
          updatedById: adminId,
        },
      });

      console.log('[Seed] Verified system settings and reference categories.');
    },
    { maxWait: 15000, timeout: 60000 },
  );
}

seedAdminAndDefaults()
  .catch((error) => {
    console.error('[Seed] Failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
