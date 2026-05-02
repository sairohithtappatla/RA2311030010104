/**
 * 0/1 Knapsack solver for the vehicle maintenance scheduling problem.
 *
 * Problem mapping:
 *   - Each vehicle task has a Duration (weight) and an Impact (value).
 *   - The depot's MechanicHours is the capacity (W).
 *   - We choose a subset of tasks (each task taken 0 or 1 times - no
 *     splitting a maintenance job in half) maximising total Impact subject
 *     to total Duration <= W.
 *
 * Algorithm:
 *   Standard bottom-up DP with the classic recurrence
 *     dp[i][w] = max(dp[i-1][w], dp[i-1][w - duration_i] + impact_i)
 *   Time:  O(n * W)
 *   Space: O(n * W)  (kept full so we can backtrack to recover the picks)
 *
 * Constraints assumed valid by the spec:
 *   - Duration and Impact are non-negative integers.
 *   - W (mechanic hours) is a non-negative integer.
 * If any task has Duration > W it is correctly never selected because the
 * DP transition `w - duration_i` would be negative.
 *
 * This module is intentionally pure: no logging, no I/O. That keeps it
 * unit-testable and reusable. The caller (scheduler service) handles the
 * surrounding observability.
 */
'use strict';

/**
 * @param {Array<{TaskID: string, Duration: number, Impact: number}>} tasks
 * @param {number} budget  Mechanic-hours available for the depot.
 * @returns {{ totalImpact: number, totalDuration: number, selectedTaskIds: string[] }}
 */
function solveKnapsack(tasks, budget) {
  const n = tasks.length;
  const W = budget;

  // dp[i][w] = best impact using the first i tasks within capacity w.
  // Using typed arrays would be faster but plain arrays keep the code
  // readable; n and W are bounded by realistic depot sizes.
  const dp = Array.from({ length: n + 1 }, () => new Array(W + 1).fill(0));

  for (let i = 1; i <= n; i++) {
    const { Duration: d, Impact: v } = tasks[i - 1];
    for (let w = 0; w <= W; w++) {
      // Default: don't take task i.
      dp[i][w] = dp[i - 1][w];
      // If we have room, consider taking it.
      if (d <= w) {
        const candidate = dp[i - 1][w - d] + v;
        if (candidate > dp[i][w]) {
          dp[i][w] = candidate;
        }
      }
    }
  }

  // Backtrack from dp[n][W] to recover which tasks were chosen.
  const selectedTaskIds = [];
  let totalDuration = 0;
  let w = W;
  for (let i = n; i >= 1; i--) {
    if (dp[i][w] !== dp[i - 1][w]) {
      // Task i was included.
      const task = tasks[i - 1];
      selectedTaskIds.push(task.TaskID);
      totalDuration += task.Duration;
      w -= task.Duration;
    }
  }
  selectedTaskIds.reverse(); // restore original ordering

  return {
    totalImpact: dp[n][W],
    totalDuration,
    selectedTaskIds,
  };
}

module.exports = { solveKnapsack };
