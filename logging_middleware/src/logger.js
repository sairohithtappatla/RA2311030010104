/**
 * Logging Middleware - Reusable Log function
 *
 * Sends structured logs to the Affordmed Test Server's evaluation log API.
 * Strictly enforces the allowed values for stack, level, and package per
 * the evaluation spec. NEVER uses console.log or any built-in logger as a
 * fallback in production paths - the only side-channel is a deliberately
 * silent network failure path so that a logging outage does not cascade
 * into application failure.
 */

const https = require('https');
const http = require('http');
const { URL } = require('url');

const LOG_ENDPOINT = 'http://20.207.122.201/evaluation-service/logs';

// Allowed enum values - lowercase only, per spec
const ALLOWED_STACKS = new Set(['backend', 'frontend']);
const ALLOWED_LEVELS = new Set(['debug', 'info', 'warn', 'error', 'fatal']);

const BACKEND_PACKAGES = new Set([
  'cache', 'controller', 'cron_job', 'db', 'domain',
  'handler', 'repository', 'route', 'service'
]);
const FRONTEND_PACKAGES = new Set([
  'api', 'component', 'hook', 'page', 'state', 'style'
]);
const SHARED_PACKAGES = new Set([
  'auth', 'config', 'middleware', 'utils'
]);

/**
 * Validate the inputs against the allowed enum sets defined in the spec.
 * Returns { valid: boolean, reason: string | null }.
 */
function validate(stack, level, pkg) {
  if (!ALLOWED_STACKS.has(stack)) {
    return { valid: false, reason: `invalid stack '${stack}'` };
  }
  if (!ALLOWED_LEVELS.has(level)) {
    return { valid: false, reason: `invalid level '${level}'` };
  }

  let allowedPackages;
  if (stack === 'backend') {
    allowedPackages = new Set([...BACKEND_PACKAGES, ...SHARED_PACKAGES]);
  } else {
    allowedPackages = new Set([...FRONTEND_PACKAGES, ...SHARED_PACKAGES]);
  }
  if (!allowedPackages.has(pkg)) {
    return { valid: false, reason: `invalid package '${pkg}' for stack '${stack}'` };
  }
  return { valid: true, reason: null };
}

/**
 * Bearer token used to authenticate against the protected log endpoint.
 * Set via the AUTH_TOKEN environment variable so the token is never
 * committed to source.
 */
function getAuthToken() {
  return process.env.AUTH_TOKEN || '';
}

/**
 * Core Log function - signature exactly as specified:
 *   Log(stack, level, package, message)
 *
 * Returns a Promise that resolves to the logID returned by the server,
 * or null if the call failed. The promise NEVER rejects so that callers
 * can `await Log(...)` without try/catch boilerplate at every call site.
 */
function Log(stack, level, pkg, message) {
  return new Promise((resolve) => {
    const validation = validate(stack, level, pkg);
    if (!validation.valid) {
      // Silent drop on invalid input - we cannot use console here per spec.
      // The failed log is reported via a single in-memory counter that
      // operators can inspect via getLoggerStats().
      _stats.invalid += 1;
      _stats.lastError = validation.reason;
      return resolve(null);
    }

    if (!message || typeof message !== 'string') {
      _stats.invalid += 1;
      _stats.lastError = 'message must be a non-empty string';
      return resolve(null);
    }

    const body = JSON.stringify({
      stack,
      level,
      package: pkg,
      message
    });

    const url = new URL(LOG_ENDPOINT);
    const transport = url.protocol === 'https:' ? https : http;

    const options = {
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      }
    };

    const token = getAuthToken();
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = transport.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode === 200 || res.statusCode === 201) {
          try {
            const parsed = JSON.parse(data);
            _stats.sent += 1;
            resolve(parsed.logID || null);
          } catch {
            _stats.failed += 1;
            resolve(null);
          }
        } else {
          _stats.failed += 1;
          _stats.lastError = `HTTP ${res.statusCode}: ${data.slice(0, 120)}`;
          resolve(null);
        }
      });
    });

    req.on('error', (err) => {
      // Network failure - do NOT crash the calling app, just count it.
      _stats.failed += 1;
      _stats.lastError = err.message;
      resolve(null);
    });

    // Reasonable timeout so a hung log endpoint does not stall the app.
    req.setTimeout(3000, () => {
      req.destroy();
      _stats.failed += 1;
      _stats.lastError = 'log request timeout';
      resolve(null);
    });

    req.write(body);
    req.end();
  });
}

// Lightweight in-memory stats so operators can introspect logger health
// without violating the "no console.log" rule.
const _stats = { sent: 0, failed: 0, invalid: 0, lastError: null };
function getLoggerStats() { return { ..._stats }; }

module.exports = { Log, getLoggerStats };
