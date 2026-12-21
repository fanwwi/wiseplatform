import { BadRequestException } from '@nestjs/common';
import { TestType } from '@prisma/client';

export const EXAM_RESULT_STATUSES = [
  'PLANNED',
  'REGISTERED',
  'AWAITING_RESULTS',
  'COMPLETED',
  'OFFICIAL',
  'CANCELLED',
] as const;

export type ExamResultStatus = (typeof EXAM_RESULT_STATUSES)[number];

const STATUSES_ALLOWING_EMPTY_SCORE = new Set<string>([
  'PLANNED',
  'REGISTERED',
  'AWAITING_RESULTS',
  'CANCELLED',
]);

/**
 * Validates standardized and custom examination scores flexibly:
 * - Planned / Registered / Awaiting Results / Cancelled exams may have an empty or pending score.
 * - Well-known numeric exams (SAT, ACT, IELTS, TOEFL, AP, IB, Duolingo) validate known ranges when a score is entered.
 * - Custom / institution-specific / additional exams (CSCA, PTE Academic, Cambridge English, GRE, GMAT, HSK, JLPT, TOPIK, OTHER)
 *   accept any non-empty scoring format (band, numeric, grade, level, percentage, pass/fail, etc.).
 */
export function validateStandardizedTestScore(
  testType: TestType,
  rawScore?: string | null,
  options?: { resultStatus?: string | null },
): void {
  const cleaned = String(rawScore ?? '').trim();
  const normalizedStatus = String(options?.resultStatus ?? 'COMPLETED')
    .trim()
    .toUpperCase();

  if (!cleaned) {
    if (STATUSES_ALLOWING_EMPTY_SCORE.has(normalizedStatus)) {
      return;
    }
    throw new BadRequestException('Test score cannot be empty.');
  }

  // Extract leading numeric score (e.g. "5 / 5" -> 5, "7.5" -> 7.5)
  const numericMatch = cleaned.match(/^(\d+(?:\.\d+)?)(?:\s*\/\s*\d+(?:\.\d+)?)?$/);

  switch (testType) {
    case TestType.SAT: {
      if (!numericMatch) {
        throw new BadRequestException('SAT score must be a number between 400 and 1600.');
      }
      const val = Number(numericMatch[1]);
      if (!Number.isInteger(val) || val < 400 || val > 1600) {
        throw new BadRequestException('SAT score must be an integer between 400 and 1600.');
      }
      return;
    }
    case TestType.ACT: {
      if (!numericMatch) {
        throw new BadRequestException('ACT score must be an integer between 1 and 36.');
      }
      const val = Number(numericMatch[1]);
      if (!Number.isInteger(val) || val < 1 || val > 36) {
        throw new BadRequestException('ACT score must be an integer between 1 and 36.');
      }
      return;
    }
    case TestType.IELTS: {
      if (!numericMatch) {
        throw new BadRequestException('IELTS score must be between 0.0 and 9.0 in 0.5 increments.');
      }
      const val = Number(numericMatch[1]);
      if (val < 0 || val > 9 || Math.round(val * 2) !== val * 2) {
        throw new BadRequestException('IELTS score must be between 0.0 and 9.0 in 0.5 increments.');
      }
      return;
    }
    case TestType.TOEFL: {
      if (!numericMatch) {
        throw new BadRequestException('TOEFL iBT score must be an integer between 0 and 120.');
      }
      const val = Number(numericMatch[1]);
      if (!Number.isInteger(val) || val < 0 || val > 120) {
        throw new BadRequestException('TOEFL iBT score must be an integer between 0 and 120.');
      }
      return;
    }
    case TestType.AP: {
      if (!numericMatch) {
        throw new BadRequestException('AP exam score must be an integer between 1 and 5.');
      }
      const val = Number(numericMatch[1]);
      if (!Number.isInteger(val) || val < 1 || val > 5) {
        throw new BadRequestException('AP exam score must be an integer between 1 and 5.');
      }
      return;
    }
    case TestType.IB: {
      if (!numericMatch) {
        throw new BadRequestException('IB score must be an integer between 1 and 45.');
      }
      const val = Number(numericMatch[1]);
      if (!Number.isInteger(val) || val < 1 || val > 45) {
        throw new BadRequestException('IB score must be an integer between 1 and 45.');
      }
      return;
    }
    case TestType.DUOLINGO: {
      if (!numericMatch) {
        throw new BadRequestException('Duolingo English Test score must be between 10 and 160.');
      }
      const val = Number(numericMatch[1]);
      if (!Number.isInteger(val) || val < 10 || val > 160) {
        throw new BadRequestException('Duolingo English Test score must be an integer between 10 and 160.');
      }
      return;
    }
    default:
      return;
  }
}
