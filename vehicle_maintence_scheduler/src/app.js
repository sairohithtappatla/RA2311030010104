/**
 * Vehicle Maintenance Scheduler - Express application entry point.
 *
 * Starts a small HTTP server exposing:
 *   GET  /api/depots          - list available depots
 *   POST /api/schedule        - run 0/1 knapsack for a depot's budget
 *   GET  /healthz             - liveness probe
 */
'use strict';

const express = require('express');
const { Log } = require('../../logging_middleware/src');
const config = require('./config');
const apiRouter = require('./routes');
const { requestLogger } = require('./middleware/requestLogger');

const app = express();

app.use(express.json());
app.use(requestLogger);

app.get('/healthz', (req, res) => res.status(200).json({ status: 'ok' }));
app.use('/api', apiRouter);

// 404 fallthrough
app.use(async (req, res) => {
  await Log('backend', 'warn', 'middleware',
    `unmatched route ${req.method} ${req.originalUrl}`);
  res.status(404).json({ error: 'not found' });
});

// Centralised error handler so unexpected throws do not crash the process
// silently.
app.use(async (err, req, res, next) => {
  await Log('backend', 'fatal', 'middleware',
    `unhandled error in request pipeline: ${err.message}`);
  res.status(500).json({ error: 'internal server error' });
});

async function start() {
  await Log('backend', 'info', 'config',
    `starting vehicle scheduler on port ${config.server.port}`);
  app.listen(config.server.port, async () => {
    await Log('backend', 'info', 'config',
      `vehicle scheduler listening on http://localhost:${config.server.port}`);
  });
}

start();

module.exports = app;
