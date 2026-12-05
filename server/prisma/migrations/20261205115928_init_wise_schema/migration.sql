-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'CURATOR', 'STUDENT');

-- CreateEnum
CREATE TYPE "SupportedLocale" AS ENUM ('EN', 'RU', 'KY');

-- CreateEnum
CREATE TYPE "CuratorStatus" AS ENUM ('ACTIVE', 'ON_LEAVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CuratorAssignmentRole" AS ENUM ('PRIMARY', 'SECONDARY');

-- CreateEnum
CREATE TYPE "AdmissionCycleStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TestType" AS ENUM ('SAT', 'IELTS', 'TOEFL', 'AP', 'IB', 'ACT', 'DUOLINGO', 'TMUA', 'TESTDAF', 'OTHER');

-- CreateEnum
CREATE TYPE "StudentActivityCategory" AS ENUM ('EXTRACURRICULAR', 'PROJECT', 'RESEARCH', 'WORK_EXPERIENCE', 'AWARD_HONOR', 'EXTERNAL_LINK');

-- CreateEnum
CREATE TYPE "ApplicationType" AS ENUM ('EARLY_ACTION', 'EARLY_DECISION', 'REGULAR_DECISION', 'UCAS', 'ROLLING');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('RESEARCHING', 'SHORTLISTED', 'APPLYING', 'SUBMITTED', 'ACCEPTED', 'WAITLISTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ApplicationRequirementType" AS ENUM ('ESSAY', 'TRANSCRIPT', 'TEST_SCORE', 'RECOMMENDATION', 'PORTFOLIO', 'FINANCIAL_AID', 'INTERVIEW', 'OTHER');

-- CreateEnum
CREATE TYPE "RequirementStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'WAIVED');

-- CreateEnum
CREATE TYPE "GoalStage" AS ENUM ('DISCOVERY', 'PROFILE_BUILDING', 'TESTING', 'SHORTLISTING', 'ESSAYS_DOCS', 'SUBMISSION');

-- CreateEnum
CREATE TYPE "PriorityLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "GoalStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'READY_FOR_REVIEW', 'COMPLETED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ASSIGNED', 'IN_PROGRESS', 'SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'APPROVED', 'OVERDUE');

-- CreateEnum
CREATE TYPE "ReviewDecision" AS ENUM ('UNDER_REVIEW', 'APPROVED', 'REVISION_REQUIRED');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('TRANSCRIPT', 'TEST_SCORE', 'ESSAY', 'RECOMMENDATION', 'FINANCIAL', 'PORTFOLIO', 'OTHER');

-- CreateEnum
CREATE TYPE "ResourceType" AS ENUM ('PDF', 'VIDEO', 'ARTICLE', 'LINK', 'GUIDE');

-- CreateEnum
CREATE TYPE "ResourceVisibility" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "AudienceType" AS ENUM ('ALL_STUDENTS', 'GROUP', 'INDIVIDUAL_STUDENT');

-- CreateEnum
CREATE TYPE "LessonProgressStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "NotificationEventType" AS ENUM ('NEW_ASSIGNMENT', 'NEW_GOAL', 'DEADLINE_CHANGED', 'DEADLINE_REMINDER', 'OVERDUE', 'NEW_FEEDBACK', 'SUBMISSION_APPROVED', 'REVISION_REQUIRED', 'NEW_PLAN_VERSION');

-- CreateEnum
CREATE TYPE "NotificationRecipientScope" AS ENUM ('ALL_STUDENTS', 'GROUP', 'INDIVIDUAL_STUDENT', 'ALL_CURATORS');

-- CreateEnum
CREATE TYPE "DigestFrequency" AS ENUM ('IMMEDIATE', 'DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "IssueCategory" AS ENUM ('MISSED_MEETING', 'BROKEN_AGREEMENT', 'REPEATED_RESUBMISSION', 'OVERDUE_ESCALATION', 'OTHER_ISSUE');

-- CreateEnum
CREATE TYPE "IssueSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "IssueStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "BackgroundEventStatus" AS ENUM ('PROCESSING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "full_name" TEXT NOT NULL,
    "initials" VARCHAR(8) NOT NULL,
    "photo_url" TEXT,
    "phone" TEXT,
    "locale" "SupportedLocale" NOT NULL DEFAULT 'EN',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "family_id" UUID NOT NULL,
    "replaced_by_token_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_reason" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "user_agent" TEXT,
    "ip_address" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admission_cycles" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "AdmissionCycleStatus" NOT NULL DEFAULT 'ACTIVE',
    "deadline_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admission_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_groups" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "curator_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "specialization" TEXT,
    "region" TEXT,
    "capacity" INTEGER NOT NULL DEFAULT 8,
    "status" "CuratorStatus" NOT NULL DEFAULT 'ACTIVE',
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rating" DECIMAL(3,2),
    "bio" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "curator_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "admission_cycle_id" UUID,
    "country" TEXT,
    "city" TEXT,
    "target_country" TEXT,
    "target_countries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "major" TEXT,
    "grade" TEXT,
    "graduation_year" INTEGER,
    "program_start_date" TIMESTAMPTZ(3),
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE',
    "attention_reason" TEXT,
    "cached_progress_percent" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_group_memberships" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT true,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_group_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "curator_student_assignments" (
    "id" UUID NOT NULL,
    "curator_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "assignment_role" "CuratorAssignmentRole" NOT NULL DEFAULT 'PRIMARY',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassigned_at" TIMESTAMPTZ(3),
    "assigned_by_id" UUID,
    "unassign_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "curator_student_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academic_profiles" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "gpa" TEXT,
    "grading_scale" TEXT,
    "sat_score" TEXT,
    "ielts_score" TEXT,
    "toefl_score" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "academic_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_schools" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "years" TEXT,
    "curriculum" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_schools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academic_records" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "term" TEXT NOT NULL,
    "gpa" TEXT NOT NULL,
    "class_rank" TEXT,
    "verification_status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "academic_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_scores" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "test_type" "TestType" NOT NULL DEFAULT 'OTHER',
    "name" TEXT NOT NULL,
    "score" TEXT NOT NULL,
    "max_score" TEXT,
    "test_date" TIMESTAMPTZ(3),
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "test_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_activities" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "category" "StudentActivityCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "role" TEXT,
    "period" TEXT,
    "impact" TEXT,
    "external_url" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "universities" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "city" TEXT,
    "website" TEXT,
    "university_type" TEXT,
    "financial_aid_info" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "universities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "university_programs" (
    "id" UUID NOT NULL,
    "university_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "degree_level" TEXT,
    "major" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "university_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "university_applications" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "university_id" UUID NOT NULL,
    "program_id" UUID,
    "intended_program_name" TEXT,
    "major" TEXT,
    "application_type" "ApplicationType" NOT NULL DEFAULT 'REGULAR_DECISION',
    "deadline_at" TIMESTAMPTZ(3),
    "status" "ApplicationStatus" NOT NULL DEFAULT 'RESEARCHING',
    "notes" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "university_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_requirements" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "requirement_type" "ApplicationRequirementType" NOT NULL DEFAULT 'OTHER',
    "status" "RequirementStatus" NOT NULL DEFAULT 'PENDING',
    "due_at" TIMESTAMPTZ(3),
    "document_id" UUID,
    "notes" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "application_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goals" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "curator_id" UUID,
    "created_by_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "stage" "GoalStage" NOT NULL DEFAULT 'DISCOVERY',
    "priority" "PriorityLevel" NOT NULL DEFAULT 'MEDIUM',
    "weight" DECIMAL(5,2) NOT NULL DEFAULT 20,
    "target_date" TIMESTAMPTZ(3),
    "progress_percent" INTEGER NOT NULL DEFAULT 0,
    "status" "GoalStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "completion_criteria" TEXT,
    "notes" TEXT,
    "confirmed_by_id" UUID,
    "confirmed_at" TIMESTAMPTZ(3),
    "plan_version" INTEGER NOT NULL DEFAULT 1,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goal_milestones" (
    "id" UUID NOT NULL,
    "goal_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "is_completed" BOOLEAN NOT NULL DEFAULT false,
    "completed_at" TIMESTAMPTZ(3),
    "due_at" TIMESTAMPTZ(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "goal_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assignment_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_templates" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priority" "PriorityLevel" NOT NULL DEFAULT 'MEDIUM',
    "default_days" INTEGER NOT NULL DEFAULT 7,
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assignment_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_template_versions" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "category_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priority" "PriorityLevel" NOT NULL DEFAULT 'MEDIUM',
    "default_days" INTEGER NOT NULL DEFAULT 7,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_template_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_distribution_batches" (
    "id" UUID NOT NULL,
    "template_id" UUID,
    "template_version_id" UUID,
    "assigned_by_id" UUID NOT NULL,
    "goal_id" UUID,
    "target_label" TEXT NOT NULL,
    "deadline_summary" TEXT,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_distribution_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_assignments" (
    "id" UUID NOT NULL,
    "template_id" UUID,
    "template_version_id" UUID,
    "distribution_batch_id" UUID,
    "student_id" UUID NOT NULL,
    "curator_id" UUID,
    "assigned_by_id" UUID NOT NULL,
    "goal_id" UUID,
    "category_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "personal_instruction" TEXT,
    "priority" "PriorityLevel" NOT NULL DEFAULT 'MEDIUM',
    "initial_deadline_at" TIMESTAMPTZ(3) NOT NULL,
    "current_deadline_at" TIMESTAMPTZ(3) NOT NULL,
    "actual_submitted_at" TIMESTAMPTZ(3),
    "reschedule_count" INTEGER NOT NULL DEFAULT 0,
    "revision_count" INTEGER NOT NULL DEFAULT 0,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_submissions" (
    "id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "text_content" TEXT,
    "external_link" TEXT,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_late" BOOLEAN NOT NULL DEFAULT false,
    "days_late" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_attachments" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "document_id" UUID,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_size_bytes" BIGINT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_reviews" (
    "id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "submission_id" UUID,
    "reviewer_id" UUID NOT NULL,
    "decision" "ReviewDecision" NOT NULL,
    "feedback" TEXT,
    "reviewed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_comments" (
    "id" UUID NOT NULL,
    "review_id" UUID,
    "assignment_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "review_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deadlines" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "assignment_id" UUID,
    "goal_id" UUID,
    "application_id" UUID,
    "created_by_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "initial_due_at" TIMESTAMPTZ(3) NOT NULL,
    "current_due_at" TIMESTAMPTZ(3) NOT NULL,
    "actual_completed_at" TIMESTAMPTZ(3),
    "reschedule_count" INTEGER NOT NULL DEFAULT 0,
    "historical_overdue" BOOLEAN NOT NULL DEFAULT false,
    "is_urgent" BOOLEAN NOT NULL DEFAULT false,
    "is_completed" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "deadlines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deadline_history" (
    "id" UUID NOT NULL,
    "deadline_id" UUID,
    "assignment_id" UUID,
    "previous_due_at" TIMESTAMPTZ(3) NOT NULL,
    "new_due_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deadline_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "student_id" UUID,
    "uploaded_by_id" UUID NOT NULL,
    "verified_by_id" UUID,
    "title" TEXT NOT NULL,
    "document_type" "DocumentType" NOT NULL DEFAULT 'OTHER',
    "verification_status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "original_file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_size_bytes" BIGINT NOT NULL,
    "storage_provider" TEXT NOT NULL DEFAULT 'local',
    "storage_key" TEXT NOT NULL,
    "checksum_sha256" TEXT,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verified_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resource_categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "resource_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resources" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "resource_type" "ResourceType" NOT NULL,
    "visibility" "ResourceVisibility" NOT NULL DEFAULT 'PUBLISHED',
    "audience_type" "AudienceType" NOT NULL DEFAULT 'ALL_STUDENTS',
    "target_group_id" UUID,
    "target_student_id" UUID,
    "external_url" TEXT,
    "document_id" UUID,
    "published_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_resource_bookmarks" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "resource_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_resource_bookmarks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_progress" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "resource_id" UUID NOT NULL,
    "status" "LessonProgressStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "progress_percent" INTEGER NOT NULL DEFAULT 0,
    "time_spent_seconds" INTEGER NOT NULL DEFAULT 0,
    "last_accessed_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "lesson_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_broadcasts" (
    "id" UUID NOT NULL,
    "sender_user_id" UUID NOT NULL,
    "event_type" "NotificationEventType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "recipient_scope" "NotificationRecipientScope" NOT NULL,
    "target_group_id" UUID,
    "target_student_id" UUID,
    "total_recipients" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_broadcasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "recipient_user_id" UUID NOT NULL,
    "sender_user_id" UUID,
    "broadcast_id" UUID,
    "event_type" "NotificationEventType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "related_entity_type" TEXT,
    "related_entity_id" TEXT,
    "target_href" TEXT,
    "admin_href" TEXT,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMPTZ(3),
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "new_submissions" BOOLEAN NOT NULL DEFAULT true,
    "overdue_alerts" BOOLEAN NOT NULL DEFAULT true,
    "deadline_reminders" BOOLEAN NOT NULL DEFAULT true,
    "goal_review_requests" BOOLEAN NOT NULL DEFAULT true,
    "assignment_updates" BOOLEAN NOT NULL DEFAULT true,
    "feedback_alerts" BOOLEAN NOT NULL DEFAULT true,
    "digest_frequency" "DigestFrequency" NOT NULL DEFAULT 'DAILY',
    "email_enabled" BOOLEAN NOT NULL DEFAULT true,
    "in_app_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_issues" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "reported_by_id" UUID NOT NULL,
    "category" "IssueCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "severity" "IssueSeverity" NOT NULL DEFAULT 'MEDIUM',
    "status" "IssueStatus" NOT NULL DEFAULT 'OPEN',
    "curator_comment" TEXT,
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_issue_history" (
    "id" UUID NOT NULL,
    "issue_id" UUID NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "previous_status" "IssueStatus",
    "new_status" "IssueStatus" NOT NULL,
    "previous_severity" "IssueSeverity",
    "new_severity" "IssueSeverity",
    "comment" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_issue_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "curator_notes" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "admin_only" BOOLEAN NOT NULL DEFAULT false,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "curator_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_logs" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID,
    "student_id" UUID,
    "curator_id" UUID,
    "category" TEXT NOT NULL,
    "action_type" TEXT NOT NULL,
    "action_description" TEXT NOT NULL,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "metadata" JSONB,
    "ip_address" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "platform_name" TEXT NOT NULL DEFAULT 'WISE Admissions Platform',
    "default_cycle_id" UUID,
    "default_timezone" TEXT NOT NULL DEFAULT 'UTC',
    "auto_deadline_reminders" BOOLEAN NOT NULL DEFAULT true,
    "deadline_reminder_days_before" INTEGER NOT NULL DEFAULT 3,
    "escalate_overdue_tasks" BOOLEAN NOT NULL DEFAULT true,
    "allow_student_self_archive" BOOLEAN NOT NULL DEFAULT false,
    "require_curator_approval" BOOLEAN NOT NULL DEFAULT true,
    "notify_on_submission" BOOLEAN NOT NULL DEFAULT true,
    "digest_frequency" "DigestFrequency" NOT NULL DEFAULT 'DAILY',
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processed_background_events" (
    "id" UUID NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "queue_name" TEXT NOT NULL,
    "job_name" TEXT NOT NULL,
    "job_id" TEXT,
    "status" "BackgroundEventStatus" NOT NULL DEFAULT 'PROCESSING',
    "payload_hash" TEXT,
    "processed_at" TIMESTAMPTZ(3),
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "processed_background_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_is_active_idx" ON "users"("role", "is_active");

-- CreateIndex
CREATE INDEX "users_archived_at_idx" ON "users"("archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_replaced_by_token_id_key" ON "refresh_tokens"("replaced_by_token_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_revoked_at_idx" ON "refresh_tokens"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "admission_cycles_name_key" ON "admission_cycles"("name");

-- CreateIndex
CREATE INDEX "admission_cycles_status_archived_at_idx" ON "admission_cycles"("status", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "student_groups_name_key" ON "student_groups"("name");

-- CreateIndex
CREATE INDEX "student_groups_archived_at_idx" ON "student_groups"("archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "curator_profiles_user_id_key" ON "curator_profiles"("user_id");

-- CreateIndex
CREATE INDEX "curator_profiles_status_archived_at_idx" ON "curator_profiles"("status", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "student_profiles_user_id_key" ON "student_profiles"("user_id");

-- CreateIndex
CREATE INDEX "student_profiles_status_archived_at_idx" ON "student_profiles"("status", "archived_at");

-- CreateIndex
CREATE INDEX "student_profiles_admission_cycle_id_idx" ON "student_profiles"("admission_cycle_id");

-- CreateIndex
CREATE INDEX "student_group_memberships_student_id_left_at_idx" ON "student_group_memberships"("student_id", "left_at");

-- CreateIndex
CREATE INDEX "student_group_memberships_group_id_left_at_idx" ON "student_group_memberships"("group_id", "left_at");

-- CreateIndex
CREATE INDEX "curator_student_assignments_curator_id_is_active_idx" ON "curator_student_assignments"("curator_id", "is_active");

-- CreateIndex
CREATE INDEX "curator_student_assignments_student_id_is_active_idx" ON "curator_student_assignments"("student_id", "is_active");

-- CreateIndex
CREATE INDEX "curator_student_assignments_student_id_assigned_at_idx" ON "curator_student_assignments"("student_id", "assigned_at");

-- CreateIndex
CREATE UNIQUE INDEX "academic_profiles_student_id_key" ON "academic_profiles"("student_id");

-- CreateIndex
CREATE INDEX "student_schools_student_id_archived_at_idx" ON "student_schools"("student_id", "archived_at");

-- CreateIndex
CREATE INDEX "academic_records_student_id_archived_at_idx" ON "academic_records"("student_id", "archived_at");

-- CreateIndex
CREATE INDEX "test_scores_student_id_test_type_archived_at_idx" ON "test_scores"("student_id", "test_type", "archived_at");

-- CreateIndex
CREATE INDEX "student_activities_student_id_category_archived_at_idx" ON "student_activities"("student_id", "category", "archived_at");

-- CreateIndex
CREATE INDEX "universities_country_archived_at_idx" ON "universities"("country", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "universities_name_country_key" ON "universities"("name", "country");

-- CreateIndex
CREATE INDEX "university_programs_university_id_archived_at_idx" ON "university_programs"("university_id", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "university_programs_university_id_name_key" ON "university_programs"("university_id", "name");

-- CreateIndex
CREATE INDEX "university_applications_student_id_status_archived_at_idx" ON "university_applications"("student_id", "status", "archived_at");

-- CreateIndex
CREATE INDEX "university_applications_university_id_idx" ON "university_applications"("university_id");

-- CreateIndex
CREATE INDEX "university_applications_deadline_at_idx" ON "university_applications"("deadline_at");

-- CreateIndex
CREATE INDEX "application_requirements_application_id_status_idx" ON "application_requirements"("application_id", "status");

-- CreateIndex
CREATE INDEX "application_requirements_due_at_idx" ON "application_requirements"("due_at");

-- CreateIndex
CREATE INDEX "goals_student_id_status_archived_at_idx" ON "goals"("student_id", "status", "archived_at");

-- CreateIndex
CREATE INDEX "goals_curator_id_status_idx" ON "goals"("curator_id", "status");

-- CreateIndex
CREATE INDEX "goals_target_date_idx" ON "goals"("target_date");

-- CreateIndex
CREATE INDEX "goal_milestones_goal_id_sort_order_idx" ON "goal_milestones"("goal_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_categories_name_key" ON "assignment_categories"("name");

-- CreateIndex
CREATE INDEX "assignment_categories_archived_at_idx" ON "assignment_categories"("archived_at");

-- CreateIndex
CREATE INDEX "assignment_templates_category_id_archived_at_idx" ON "assignment_templates"("category_id", "archived_at");

-- CreateIndex
CREATE INDEX "assignment_template_versions_template_id_idx" ON "assignment_template_versions"("template_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_template_versions_template_id_version_number_key" ON "assignment_template_versions"("template_id", "version_number");

-- CreateIndex
CREATE INDEX "assignment_distribution_batches_assigned_by_id_assigned_at_idx" ON "assignment_distribution_batches"("assigned_by_id", "assigned_at");

-- CreateIndex
CREATE INDEX "assignment_distribution_batches_template_id_idx" ON "assignment_distribution_batches"("template_id");

-- CreateIndex
CREATE INDEX "student_assignments_student_id_status_archived_at_idx" ON "student_assignments"("student_id", "status", "archived_at");

-- CreateIndex
CREATE INDEX "student_assignments_curator_id_status_archived_at_idx" ON "student_assignments"("curator_id", "status", "archived_at");

-- CreateIndex
CREATE INDEX "student_assignments_current_deadline_at_status_idx" ON "student_assignments"("current_deadline_at", "status");

-- CreateIndex
CREATE INDEX "student_assignments_goal_id_idx" ON "student_assignments"("goal_id");

-- CreateIndex
CREATE INDEX "assignment_submissions_student_id_submitted_at_idx" ON "assignment_submissions"("student_id", "submitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_submissions_assignment_id_attempt_number_key" ON "assignment_submissions"("assignment_id", "attempt_number");

-- CreateIndex
CREATE INDEX "submission_attachments_submission_id_idx" ON "submission_attachments"("submission_id");

-- CreateIndex
CREATE INDEX "assignment_reviews_assignment_id_reviewed_at_idx" ON "assignment_reviews"("assignment_id", "reviewed_at");

-- CreateIndex
CREATE INDEX "assignment_reviews_submission_id_idx" ON "assignment_reviews"("submission_id");

-- CreateIndex
CREATE INDEX "assignment_reviews_reviewer_id_idx" ON "assignment_reviews"("reviewer_id");

-- CreateIndex
CREATE INDEX "review_comments_assignment_id_created_at_idx" ON "review_comments"("assignment_id", "created_at");

-- CreateIndex
CREATE INDEX "review_comments_review_id_idx" ON "review_comments"("review_id");

-- CreateIndex
CREATE UNIQUE INDEX "deadlines_assignment_id_key" ON "deadlines"("assignment_id");

-- CreateIndex
CREATE INDEX "deadlines_student_id_is_completed_current_due_at_idx" ON "deadlines"("student_id", "is_completed", "current_due_at");

-- CreateIndex
CREATE INDEX "deadlines_current_due_at_is_completed_archived_at_idx" ON "deadlines"("current_due_at", "is_completed", "archived_at");

-- CreateIndex
CREATE INDEX "deadline_history_deadline_id_changed_at_idx" ON "deadline_history"("deadline_id", "changed_at");

-- CreateIndex
CREATE INDEX "deadline_history_assignment_id_changed_at_idx" ON "deadline_history"("assignment_id", "changed_at");

-- CreateIndex
CREATE UNIQUE INDEX "documents_storage_key_key" ON "documents"("storage_key");

-- CreateIndex
CREATE INDEX "documents_student_id_document_type_archived_at_idx" ON "documents"("student_id", "document_type", "archived_at");

-- CreateIndex
CREATE INDEX "documents_verification_status_idx" ON "documents"("verification_status");

-- CreateIndex
CREATE UNIQUE INDEX "resource_categories_name_key" ON "resource_categories"("name");

-- CreateIndex
CREATE INDEX "resource_categories_archived_at_idx" ON "resource_categories"("archived_at");

-- CreateIndex
CREATE INDEX "resources_visibility_archived_at_idx" ON "resources"("visibility", "archived_at");

-- CreateIndex
CREATE INDEX "resources_audience_type_target_group_id_target_student_id_idx" ON "resources"("audience_type", "target_group_id", "target_student_id");

-- CreateIndex
CREATE INDEX "resources_category_id_idx" ON "resources"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_resource_bookmarks_student_id_resource_id_key" ON "student_resource_bookmarks"("student_id", "resource_id");

-- CreateIndex
CREATE INDEX "lesson_progress_student_id_status_idx" ON "lesson_progress"("student_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_progress_student_id_resource_id_key" ON "lesson_progress"("student_id", "resource_id");

-- CreateIndex
CREATE INDEX "notification_broadcasts_sender_user_id_sent_at_idx" ON "notification_broadcasts"("sender_user_id", "sent_at");

-- CreateIndex
CREATE INDEX "notifications_recipient_user_id_is_read_sent_at_idx" ON "notifications"("recipient_user_id", "is_read", "sent_at");

-- CreateIndex
CREATE INDEX "notifications_broadcast_id_idx" ON "notifications"("broadcast_id");

-- CreateIndex
CREATE INDEX "notifications_event_type_idx" ON "notifications"("event_type");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_user_id_key" ON "notification_preferences"("user_id");

-- CreateIndex
CREATE INDEX "student_issues_student_id_status_archived_at_idx" ON "student_issues"("student_id", "status", "archived_at");

-- CreateIndex
CREATE INDEX "student_issues_severity_status_idx" ON "student_issues"("severity", "status");

-- CreateIndex
CREATE INDEX "student_issue_history_issue_id_created_at_idx" ON "student_issue_history"("issue_id", "created_at");

-- CreateIndex
CREATE INDEX "curator_notes_student_id_admin_only_archived_at_idx" ON "curator_notes"("student_id", "admin_only", "archived_at");

-- CreateIndex
CREATE INDEX "activity_logs_student_id_created_at_idx" ON "activity_logs"("student_id", "created_at");

-- CreateIndex
CREATE INDEX "activity_logs_curator_id_created_at_idx" ON "activity_logs"("curator_id", "created_at");

-- CreateIndex
CREATE INDEX "activity_logs_category_created_at_idx" ON "activity_logs"("category", "created_at");

-- CreateIndex
CREATE INDEX "activity_logs_actor_user_id_created_at_idx" ON "activity_logs"("actor_user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "processed_background_events_idempotency_key_key" ON "processed_background_events"("idempotency_key");

-- CreateIndex
CREATE INDEX "processed_background_events_queue_name_status_idx" ON "processed_background_events"("queue_name", "status");

-- CreateIndex
CREATE INDEX "processed_background_events_created_at_idx" ON "processed_background_events"("created_at");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_replaced_by_token_id_fkey" FOREIGN KEY ("replaced_by_token_id") REFERENCES "refresh_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "curator_profiles" ADD CONSTRAINT "curator_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_profiles" ADD CONSTRAINT "student_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_profiles" ADD CONSTRAINT "student_profiles_admission_cycle_id_fkey" FOREIGN KEY ("admission_cycle_id") REFERENCES "admission_cycles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_group_memberships" ADD CONSTRAINT "student_group_memberships_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_group_memberships" ADD CONSTRAINT "student_group_memberships_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "student_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "curator_student_assignments" ADD CONSTRAINT "curator_student_assignments_curator_id_fkey" FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "curator_student_assignments" ADD CONSTRAINT "curator_student_assignments_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "curator_student_assignments" ADD CONSTRAINT "curator_student_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academic_profiles" ADD CONSTRAINT "academic_profiles_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_schools" ADD CONSTRAINT "student_schools_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academic_records" ADD CONSTRAINT "academic_records_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_scores" ADD CONSTRAINT "test_scores_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_activities" ADD CONSTRAINT "student_activities_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "university_programs" ADD CONSTRAINT "university_programs_university_id_fkey" FOREIGN KEY ("university_id") REFERENCES "universities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "university_applications" ADD CONSTRAINT "university_applications_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "university_applications" ADD CONSTRAINT "university_applications_university_id_fkey" FOREIGN KEY ("university_id") REFERENCES "universities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "university_applications" ADD CONSTRAINT "university_applications_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "university_programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_requirements" ADD CONSTRAINT "application_requirements_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "university_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_requirements" ADD CONSTRAINT "application_requirements_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_curator_id_fkey" FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal_milestones" ADD CONSTRAINT "goal_milestones_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_templates" ADD CONSTRAINT "assignment_templates_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "assignment_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_templates" ADD CONSTRAINT "assignment_templates_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_template_versions" ADD CONSTRAINT "assignment_template_versions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "assignment_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_template_versions" ADD CONSTRAINT "assignment_template_versions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "assignment_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_template_versions" ADD CONSTRAINT "assignment_template_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_distribution_batches" ADD CONSTRAINT "assignment_distribution_batches_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "assignment_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_distribution_batches" ADD CONSTRAINT "assignment_distribution_batches_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "assignment_template_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_distribution_batches" ADD CONSTRAINT "assignment_distribution_batches_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_distribution_batches" ADD CONSTRAINT "assignment_distribution_batches_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "assignment_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "assignment_template_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_distribution_batch_id_fkey" FOREIGN KEY ("distribution_batch_id") REFERENCES "assignment_distribution_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_curator_id_fkey" FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_assignments" ADD CONSTRAINT "student_assignments_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "assignment_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "student_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_attachments" ADD CONSTRAINT "submission_attachments_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "assignment_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_attachments" ADD CONSTRAINT "submission_attachments_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_reviews" ADD CONSTRAINT "assignment_reviews_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "student_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_reviews" ADD CONSTRAINT "assignment_reviews_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "assignment_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_reviews" ADD CONSTRAINT "assignment_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_comments" ADD CONSTRAINT "review_comments_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "assignment_reviews"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_comments" ADD CONSTRAINT "review_comments_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "student_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_comments" ADD CONSTRAINT "review_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "student_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "university_applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadline_history" ADD CONSTRAINT "deadline_history_deadline_id_fkey" FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadline_history" ADD CONSTRAINT "deadline_history_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "student_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadline_history" ADD CONSTRAINT "deadline_history_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resources" ADD CONSTRAINT "resources_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "resource_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resources" ADD CONSTRAINT "resources_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resources" ADD CONSTRAINT "resources_target_group_id_fkey" FOREIGN KEY ("target_group_id") REFERENCES "student_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resources" ADD CONSTRAINT "resources_target_student_id_fkey" FOREIGN KEY ("target_student_id") REFERENCES "student_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resources" ADD CONSTRAINT "resources_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_resource_bookmarks" ADD CONSTRAINT "student_resource_bookmarks_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_resource_bookmarks" ADD CONSTRAINT "student_resource_bookmarks_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_broadcasts" ADD CONSTRAINT "notification_broadcasts_sender_user_id_fkey" FOREIGN KEY ("sender_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_broadcasts" ADD CONSTRAINT "notification_broadcasts_target_group_id_fkey" FOREIGN KEY ("target_group_id") REFERENCES "student_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_broadcasts" ADD CONSTRAINT "notification_broadcasts_target_student_id_fkey" FOREIGN KEY ("target_student_id") REFERENCES "student_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_sender_user_id_fkey" FOREIGN KEY ("sender_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_broadcast_id_fkey" FOREIGN KEY ("broadcast_id") REFERENCES "notification_broadcasts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_issues" ADD CONSTRAINT "student_issues_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_issues" ADD CONSTRAINT "student_issues_reported_by_id_fkey" FOREIGN KEY ("reported_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_issues" ADD CONSTRAINT "student_issues_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_issue_history" ADD CONSTRAINT "student_issue_history_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "student_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_issue_history" ADD CONSTRAINT "student_issue_history_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "curator_notes" ADD CONSTRAINT "curator_notes_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "curator_notes" ADD CONSTRAINT "curator_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_curator_id_fkey" FOREIGN KEY ("curator_id") REFERENCES "curator_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_default_cycle_id_fkey" FOREIGN KEY ("default_cycle_id") REFERENCES "admission_cycles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- =============================================================================
-- WISE Business Rule Constraints (PostgreSQL Partial Unique Indexes & Checks)
-- =============================================================================

-- Enforce exactly one Admin account in the platform
CREATE UNIQUE INDEX "users_single_admin_idx"
  ON "users" ("role")
  WHERE "role" = 'ADMIN';

-- Prevent duplicate active curator-student assignment pairs while keeping history
CREATE UNIQUE INDEX "curator_student_active_pair_idx"
  ON "curator_student_assignments" ("curator_id", "student_id")
  WHERE "is_active" = true;

-- Enforce at most one active PRIMARY curator per student
CREATE UNIQUE INDEX "curator_student_active_primary_idx"
  ON "curator_student_assignments" ("student_id")
  WHERE "is_active" = true AND "assignment_role" = 'PRIMARY';

-- Ensure positive goal weights and curator capacities
ALTER TABLE "goals"
  ADD CONSTRAINT "goals_weight_positive_chk" CHECK ("weight" > 0);

ALTER TABLE "curator_profiles"
  ADD CONSTRAINT "curator_capacity_positive_chk" CHECK ("capacity" > 0);
