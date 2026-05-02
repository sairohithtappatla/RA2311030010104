/**
 * Public entry point for the logging middleware package.
 * Both backend services in this repo consume the Log function from here.
 */
const { Log, getLoggerStats } = require('./logger');

module.exports = { Log, getLoggerStats };
