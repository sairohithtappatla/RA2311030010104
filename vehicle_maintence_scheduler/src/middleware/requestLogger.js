/**
 * Request-logger middleware. Emits one `info` log per incoming request
 * with method, path, status, and elapsed time once the response is sent.
 *
 * This middleware is intentionally simple: structured logs are emitted
 * via the shared Log() utility so every entry flows through the
 * evaluation log pipeline.
 */
'use strict';

const { Log } = require('../../../logging_middleware/src');

function requestLogger(req, res, next) {
  const start = Date.now();
  res.on('finish', async () => {
    const elapsed = Date.now() - start;
    const level = res.statusCode >= 500 ? 'error'
                : res.statusCode >= 400 ? 'warn'
                : 'info';
    await Log('backend', level, 'middleware',
      `${req.method} ${req.originalUrl} -> ${res.statusCode} in ${elapsed}ms`);
  });
  next();
}

module.exports = { requestLogger };
