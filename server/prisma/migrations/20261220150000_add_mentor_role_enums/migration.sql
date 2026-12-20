-- AlterEnum: Add first-class MENTOR role and ALL_MENTORS notification scope
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'MENTOR';
ALTER TYPE "NotificationRecipientScope" ADD VALUE IF NOT EXISTS 'ALL_MENTORS';
