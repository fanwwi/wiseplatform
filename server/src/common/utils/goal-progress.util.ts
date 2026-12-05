import { GoalStatus } from '@prisma/client';

export interface WeightedGoalInput {
  id?: string;
  weight: number | { toNumber(): number };
  status: GoalStatus;
  archivedAt?: Date | null;
}

/**
 * Calculates overall student progress strictly from approved/completed
 * active goals and their positive numeric weights, avoiding double-counting.
 *
 * Formula:
 *   round((sum(weight of COMPLETED active goals) / sum(weight of all active goals)) * 100)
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

  const totalWeight = activeGoals.reduce(
    (sum, goal) => sum + Math.max(0, numericWeight(goal.weight)),
    0,
  );

  if (totalWeight <= 0) {
    const completedCount = activeGoals.filter(
      (goal) => goal.status === GoalStatus.COMPLETED,
    ).length;
    return Math.round((completedCount / activeGoals.length) * 100);
  }

  const completedWeight = activeGoals
    .filter((goal) => goal.status === GoalStatus.COMPLETED)
    .reduce((sum, goal) => sum + Math.max(0, numericWeight(goal.weight)), 0);

  return Math.round((completedWeight / totalWeight) * 100);
}
