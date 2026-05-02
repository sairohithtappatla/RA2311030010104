/**
 * Centralised configuration for the vehicle maintenance scheduler.
 * Endpoints are defined in one place so they can be swapped (e.g. for
 * a staging environment) without touching service code.
 */
'use strict';

module.exports = {
  evaluationService: {
    baseUrl: 'http://20.207.122.201/evaluation-service',
    depotsPath: '/depots',
    vehiclesPath: '/vehicles',
  },
  server: {
    port: Number(process.env.PORT) || 3001,
  },
  http: {
    requestTimeoutMs: 5000,
  },
};
