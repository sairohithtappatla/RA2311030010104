/**
 * evaluationService - thin wrapper around the upstream evaluation-service
 * endpoints for depots and vehicle tasks. Keeping the upstream calls in a
 * dedicated service module means the controller stays focused on request
 * shaping and response shaping, not transport concerns.
 */
'use strict';

const { Log } = require('../../../logging_middleware/src');
const config = require('../config');
const { getJson } = require('../utils/httpClient');

async function fetchDepots() {
  const url = config.evaluationService.baseUrl + config.evaluationService.depotsPath;
  await Log('backend', 'info', 'service', `requesting depots list from ${config.evaluationService.depotsPath}`);
  const body = await getJson(url);
  if (!body || !Array.isArray(body.depots)) {
    await Log('backend', 'error', 'service', 'depots response missing expected "depots" array');
    throw new Error('malformed depots response');
  }
  await Log('backend', 'info', 'service', `received ${body.depots.length} depots from upstream`);
  return body.depots;
}

async function fetchVehicleTasks() {
  const url = config.evaluationService.baseUrl + config.evaluationService.vehiclesPath;
  await Log('backend', 'info', 'service', `requesting vehicle task list from ${config.evaluationService.vehiclesPath}`);
  const body = await getJson(url);
  if (!body || !Array.isArray(body.vehicles)) {
    await Log('backend', 'error', 'service', 'vehicles response missing expected "vehicles" array');
    throw new Error('malformed vehicles response');
  }
  await Log('backend', 'info', 'service', `received ${body.vehicles.length} vehicle tasks from upstream`);
  return body.vehicles;
}

module.exports = { fetchDepots, fetchVehicleTasks };
