/**
 * notificationsService - fetches the notification list from the upstream
 * evaluation-service. Mirrors the patterns in the vehicle scheduler
 * service so the two microservices share the same upstream contract.
 */
'use strict';

const http = require('http');
const https = require('https');
const { URL } = require('url');
const { Log } = require('../../../logging_middleware/src');

const ENDPOINT = 'http://20.207.122.201/evaluation-service/notifications';

function getAuthToken() {
  return process.env.AUTH_TOKEN || '';
}

function fetchNotifications() {
  return new Promise((resolve, reject) => {
    const url = new URL(ENDPOINT);
    const transport = url.protocol === 'https:' ? https : http;

    const options = {
      hostname: url.hostname,
      port: url.port || 80,
      path: url.pathname,
      method: 'GET',
      headers: { 'Accept': 'application/json' },
    };
    const token = getAuthToken();
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = transport.request(options, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', async () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          await Log('backend', 'error', 'service',
            `notifications upstream returned status ${res.statusCode}`);
          return reject(new Error(`upstream returned ${res.statusCode}`));
        }
        try {
          const body = JSON.parse(data);
          if (!body || !Array.isArray(body.notifications)) {
            await Log('backend', 'error', 'service',
              'notifications response missing expected "notifications" array');
            return reject(new Error('malformed notifications response'));
          }
          await Log('backend', 'info', 'service',
            `fetched ${body.notifications.length} notifications from upstream`);
          resolve(body.notifications);
        } catch (err) {
          await Log('backend', 'error', 'service',
            `failed to parse notifications JSON: ${err.message}`);
          reject(err);
        }
      });
    });

    req.on('error', async (err) => {
      await Log('backend', 'error', 'service',
        `network error contacting notifications endpoint: ${err.message}`);
      reject(err);
    });
    req.setTimeout(5000, () => {
      req.destroy();
      reject(new Error('timeout calling notifications endpoint'));
    });
    req.end();
  });
}

module.exports = { fetchNotifications };
