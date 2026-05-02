/**
 * scheduleController - HTTP boundary for the maintenance scheduler.
 * Validates input, delegates to the service layer, and shapes the response.
 *
 * Per the spec: no auth in this app (users assumed pre-authorised).
 */
'use strict';

const { Log } = require('../../../logging_middleware/src');
const {
  buildScheduleForDepot,
  DepotNotFoundError,
} = require('../services/schedulerService');

/**
 * POST /api/schedule
 * Body: { "depotId": <number> }
 *
 * Returns the optimal task set for the depot's mechanic-hour budget.
 */
async function postSchedule(req, res) {
  const { depotId } = req.body || {};

  // Type checking is explicit because the spec calls out
  // "received string, expected bool"-style logging as a worked example.
  if (typeof depotId !== 'number' || !Number.isInteger(depotId) || depotId <= 0) {
    await Log('backend', 'error', 'handler',
      `received depotId of type ${typeof depotId} with value ${JSON.stringify(depotId)}, ` +
      `expected positive integer`);
    return res.status(400).json({
      error: 'depotId must be a positive integer',
    });
  }

  try {
    const result = await buildScheduleForDepot(depotId);
    await Log('backend', 'info', 'handler',
      `schedule built successfully for depot ${depotId}`);
    return res.status(200).json(result);
  } catch (err) {
    if (err instanceof DepotNotFoundError) {
      await Log('backend', 'warn', 'handler',
        `client requested unknown depot ID ${err.depotId}`);
      return res.status(404).json({ error: err.message });
    }
    await Log('backend', 'error', 'handler',
      `unexpected error while building schedule: ${err.message}`);
    return res.status(502).json({ error: 'failed to build schedule' });
  }
}

/**
 * GET /api/depots
 * Convenience passthrough so users of this API can see what depot IDs
 * are available without hitting the upstream service directly.
 */
async function getDepots(req, res) {
  const { fetchDepots } = require('../services/evaluationService');
  try {
    const depots = await fetchDepots();
    return res.status(200).json({ depots });
  } catch (err) {
    await Log('backend', 'error', 'handler',
      `failed to list depots: ${err.message}`);
    return res.status(502).json({ error: 'failed to list depots' });
  }
}

module.exports = { postSchedule, getDepots };
