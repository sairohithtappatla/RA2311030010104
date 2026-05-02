/**
 * Minimal authenticated HTTP GET client.
 *
 * The evaluation-service routes are protected and require a bearer token
 * supplied via the AUTH_TOKEN environment variable. We intentionally avoid
 * pulling in axios/got just to make a GET request - keeping the dependency
 * surface tiny matches the spec's "no external libraries for the algorithms
 * themselves" spirit and reduces install time during evaluation.
 */
'use strict';

const http = require('http');
const https = require('https');
const { URL } = require('url');
const { Log } = require('../../../logging_middleware/src');
const config = require('../config');

function getAuthToken() {
  return process.env.AUTH_TOKEN || '';
}

/**
 * GET a JSON resource. Resolves to the parsed body on 2xx, rejects with a
 * descriptive Error otherwise. Caller is expected to handle the rejection.
 */
function getJson(fullUrl) {
  return new Promise((resolve, reject) => {
    const url = new URL(fullUrl);
    const transport = url.protocol === 'https:' ? https : http;

    const options = {
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search,
      method: 'GET',
      headers: { 'Accept': 'application/json' },
    };

    const token = getAuthToken();
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = transport.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', async () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(JSON.parse(data));
          } catch (err) {
            await Log('backend', 'error', 'utils',
              `failed to parse JSON response from ${url.pathname}: ${err.message}`);
            reject(new Error(`invalid JSON from ${url.pathname}`));
          }
        } else {
          await Log('backend', 'error', 'utils',
            `upstream GET ${url.pathname} returned status ${res.statusCode}`);
          reject(new Error(`upstream returned ${res.statusCode}`));
        }
      });
    });

    req.on('error', async (err) => {
      await Log('backend', 'error', 'utils',
        `network error contacting ${url.pathname}: ${err.message}`);
      reject(err);
    });

    req.setTimeout(config.http.requestTimeoutMs, () => {
      req.destroy();
      reject(new Error(`timeout calling ${url.pathname}`));
    });

    req.end();
  });
}

module.exports = { getJson };
