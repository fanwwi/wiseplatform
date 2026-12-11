import { AssignmentStatus, GoalStatus, MilestoneStatus } from '@prisma/client';

export interface MilestoneTaskProgressInput {
  id?: string;
  status: AssignmentStatus | string;
  archivedAt?: Date | null;
}

export interface MilestoneProgressInput {
  id?: string;
  status: MilestoneStatus;
  archivedAt?: Date | null;
  assignments?: MilestoneTaskProgressInput[];
}

export interface WeightedGoalInput {
  id?: string;
  weight: number | { toNumber(): number };
  status: GoalStatus;
  archivedAt?: Date | null;
  milestones?: MilestoneProgressInput[];
}

/**
 * Computes completion ratio [0, 1] for a single milestone.
 * - If curator approved the milestone, ratio is 1.
 * - If milestone has active tasks, progress is calculated from APPROVED tasks / total active tasks.
 * - Legacy title-only milestones with 0 tasks rely solely on MilestoneStatus.APPROVED.
 */
export function calculateMilestoneCompletionRatio(
  milestone: MilestoneProgressInput,
): number {
  if (milestone.status === MilestoneStatus.APPROVED) {
    return 1;
  }
  const activeTasks = Array.isArray(milestone.assignments)
    ? milestone.assignments.filter((t) => !t.archivedAt)
    : [];
  if (activeTasks.length > 0) {
    const approvedTasks = activeTasks.filter(
      (t) => t.status === AssignmentStatus.APPROVED,
    ).length;
    return approvedTasks / activeTasks.length;
  }
  return 0;
}

/**
 * Calculates an individual goal's progress percentage from its milestones
 * and their associated approved tasks.
 * Checking a draft checkbox or submitting work NEVER increases goal progress.
 */
export function calculateGoalProgressFromMilestones(
  milestones: MilestoneProgressInput[],
  goalStatus: GoalStatus,
): number {
  if (goalStatus === GoalStatus.COMPLETED) {
    return 100;
  }

  const seenIds = new Set<string>();
  const activeMilestones: MilestoneProgressInput[] = [];

  for (const ms of milestones) {
    if (ms.archivedAt) continue;
    if (ms.id) {
      if (seenIds.has(ms.id)) continue;
      seenIds.add(ms.id);
    }
    activeMilestones.push(ms);
  }

  if (activeMilestones.length > 0) {
    const ratioSum = activeMilestones.reduce(
      (sum, ms) => sum + calculateMilestoneCompletionRatio(ms),
      0,
    );
    return Math.round((ratioSum / activeMilestones.length) * 100);
  }

  return 0;
}

/**
 * Calculates overall student progress from approved goals and task-based milestones,
 * weighted by goal weight, avoiding double-counting.
 */
export function calculateWeightedGoalProgress(goals: WeightedGoalInput[]): number {
  const seenIds = new Set<string>();
  const activeGoals: WeightedGoalInput[] = [];

  for (const goal of goals) {
    if (goal.archivedAt) continue;
    if (goal.id) {
      if (seenIds.has(goal.id)) continue;
      seenIds.add(goal.id);
    }
    activeGoals.push(goal);
  }

  if (activeGoals.length === 0) {
    return 0;
  }

  const numericWeight = (w: WeightedGoalInput['weight']): number =>
    typeof w === 'number' ? w : w.toNumber();

  const completionRatio = (goal: WeightedGoalInput): number => {
    if (goal.status === GoalStatus.COMPLETED) {
      return 1;
    }
    if (Array.isArray(goal.milestones)) {
      const activeMilestones = goal.milestones.filter((m) => !m.archivedAt);
      if (activeMilestones.length > 0) {
        const ratioSum = activeMilestones.reduce(
          (sum, m) => sum + calculateMilestoneCompletionRatio(m),
          0,
        );
        return ratioSum / activeMilestones.length;
      }
    }
    return 0;
  };

  const totalWeight = activeGoals.reduce(
    (sum, goal) => sum + Math.max(0, numericWeight(goal.weight)),
    0,
  );

  if (totalWeight <= 0) {
    const completedSum = activeGoals.reduce(
      (sum, goal) => sum + completionRatio(goal),
      0,
    );
    return Math.round((completedSum / activeGoals.length) * 100);
  }

  const completedWeight = activeGoals.reduce(
    (sum, goal) =>
      sum + Math.max(0, numericWeight(goal.weight)) * completionRatio(goal),
    0,
  );

  return Math.round((completedWeight / totalWeight) * 100);
}
