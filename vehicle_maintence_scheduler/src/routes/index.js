/**
 * Express router for the vehicle scheduler API.
 */
'use strict';

const express = require('express');
const { postSchedule, getDepots } = require('../controllers/scheduleController');
const { Log } = require('../../../logging_middleware/src');

const router = express.Router();

router.get('/depots', async (req, res, next) => {
  await Log('backend', 'debug', 'route', 'GET /api/depots received');
  return getDepots(req, res, next);
});

router.post('/schedule', async (req, res, next) => {
  await Log('backend', 'debug', 'route', 'POST /api/schedule received');
  return postSchedule(req, res, next);
});

module.exports = router;
