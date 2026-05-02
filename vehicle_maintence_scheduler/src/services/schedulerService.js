/**
 * schedulerService - orchestrates the end-to-end vehicle scheduling flow:
 *   1. Fetch depots and tasks from the evaluation service.
 *   2. Locate the requested depot to read its mechanic-hour budget.
 *   3. Run 0/1 knapsack to pick the optimal task set.
 *   4. Return a structured result for the controller to serialise.
 *
 * This is deliberately the only place that combines upstream data with the
 * solver, so swapping the data source (e.g. cached snapshot for a load
 * test) only touches one module.
 */
'use strict';

const { Log } = require('../../../logging_middleware/src');
const { fetchDepots, fetchVehicleTasks } = require('./evaluationService');
const { solveKnapsack } = require('./knapsackSolver');

class DepotNotFoundError extends Error {
  constructor(depotId) {
    super(`depot with ID ${depotId} not found`);
    this.name = 'DepotNotFoundError';
    this.depotId = depotId;
  }
}

/**
 * Build a maintenance schedule for the given depot.
 *
 * @param {number} depotId
 * @returns {Promise<object>} schedule result
 */
async function buildScheduleForDepot(depotId) {
  await Log('backend', 'info', 'service',
    `building maintenance schedule for depot ID ${depotId}`);

  const [depots, tasks] = await Promise.all([
    fetchDepots(),
    fetchVehicleTasks(),
  ]);

  const depot = depots.find((d) => d.ID === depotId);
  if (!depot) {
    await Log('backend', 'warn', 'service',
      `depot lookup failed: no depot with ID ${depotId} in upstream list`);
    throw new DepotNotFoundError(depotId);
  }

  const budget = depot.MechanicHours;
  await Log('backend', 'info', 'service',
    `running 0/1 knapsack on ${tasks.length} tasks with budget ${budget} mechanic-hours`);

  const startedAt = Date.now();
  const result = solveKnapsack(tasks, budget);
  const elapsedMs = Date.now() - startedAt;

  await Log('backend', 'info', 'service',
    `knapsack solved in ${elapsedMs}ms: selected ${result.selectedTaskIds.length} tasks ` +
    `with total impact ${result.totalImpact} and duration ${result.totalDuration}/${budget}`);

  return {
    depotID: depot.ID,
    mechanicHours: budget,
    totalImpact: result.totalImpact,
    totalDuration: result.totalDuration,
    selectedTaskIds: result.selectedTaskIds,
    selectedTaskCount: result.selectedTaskIds.length,
    solveTimeMs: elapsedMs,
  };
}

module.exports = { buildScheduleForDepot, DepotNotFoundError };
