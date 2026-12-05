import { GoalStatus } from '@prisma/client';
import { calculateWeightedGoalProgress } from './goal-progress.util';

describe('calculateWeightedGoalProgress', () => {
  it('returns 0 when no active goals exist', () => {
    expect(calculateWeightedGoalProgress([])).toBe(0);
    expect(
      calculateWeightedGoalProgress([
        { weight: 50, status: GoalStatus.COMPLETED, archivedAt: new Date() },
      ]),
    ).toBe(0);
  });

  it('calculates progress strictly from COMPLETED goals and their weights', () => {
    const progress = calculateWeightedGoalProgress([
      { weight: 20, status: GoalStatus.COMPLETED },
      { weight: 25, status: GoalStatus.COMPLETED },
      { weight: 30, status: GoalStatus.READY_FOR_REVIEW },
      { weight: 25, status: GoalStatus.IN_PROGRESS },
    ]);

    // (20 + 25) / 100 = 45%
    expect(progress).toBe(45);
  });

  it('ignores archived goals when computing total and completed weights', () => {
    const progress = calculateWeightedGoalProgress([
      { weight: 40, status: GoalStatus.COMPLETED },
      { weight: 60, status: GoalStatus.IN_PROGRESS },
      { weight: 100, status: GoalStatus.COMPLETED, archivedAt: new Date() },
    ]);

    expect(progress).toBe(40);
  });

  it('deduplicates goals by id to prevent double-counting', () => {
    const progress = calculateWeightedGoalProgress([
      { id: 'g1', weight: 50, status: GoalStatus.COMPLETED },
      { id: 'g1', weight: 50, status: GoalStatus.COMPLETED },
      { id: 'g2', weight: 50, status: GoalStatus.IN_PROGRESS },
    ]);

    expect(progress).toBe(50);
  });
});
