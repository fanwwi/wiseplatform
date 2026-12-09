import { GoalStatus, MilestoneStatus } from '@prisma/client';

export interface MilestoneProgressInput {
  id?: string;
  status: MilestoneStatus;
  archivedAt?: Date | null;
}

export interface WeightedGoalInput {
  id?: string;
  weight: number | { toNumber(): number };
  status: GoalStatus;
  archivedAt?: Date | null;
  milestones?: MilestoneProgressInput[];
}

/**
 * Calculates an individual goal's progress percentage strictly from
 * curator-approved milestones (MilestoneStatus.APPROVED).
 * Checking a checkbox or submitting a milestone NEVER increases goal progress.
 */
export function calculateGoalProgressFromMilestones(
  milestones: MilestoneProgressInput[],
  goalStatus: GoalStatus,
): number {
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
    const approvedCount = activeMilestones.filter(
      (ms) => ms.status === MilestoneStatus.APPROVED,
    ).length;
    return Math.round((approvedCount / activeMilestones.length) * 100);
  }

  return goalStatus === GoalStatus.COMPLETED ? 100 : 0;
}

/**
 * Calculates overall student progress strictly from curator-approved goals
 * and curator-approved milestones, weighted by goal weight, avoiding double-counting.
 *
 * - If a goal is COMPLETED, 100% of its weight counts.
 * - Else if a goal has active milestones, (approvedMilestones / totalActiveMilestones) * weight counts.
 * - Else 0% of its weight counts.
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
        const approvedCount = activeMilestones.filter(
          (m) => m.status === MilestoneStatus.APPROVED,
        ).length;
        return approvedCount / activeMilestones.length;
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
