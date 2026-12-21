-- AlterEnum: Add NOT_ACCEPTED explicit rejection status & review decision
ALTER TYPE "AssignmentStatus" ADD VALUE IF NOT EXISTS 'NOT_ACCEPTED';
ALTER TYPE "ReviewDecision" ADD VALUE IF NOT EXISTS 'NOT_ACCEPTED';
