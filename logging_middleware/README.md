# Logging Middleware

This folder has the shared `Log(stack, level, package, message)` function.
It sends logs to:

```text
http://20.207.122.201/evaluation-service/logs
```

## Use

```js
const { Log } = require('./src');

await Log('backend', 'info', 'service', 'fetched vehicle tasks');
await Log('backend', 'error', 'handler', 'invalid depotId');
```

## Env

```env
AUTH_TOKEN=your-token
```

The token is sent as:

```text
Authorization: Bearer <token>
```

## Allowed values

```text
stack: backend, frontend
level: debug, info, warn, error, fatal
```

Backend packages:

```text
cache, controller, cron_job, db, domain, handler, repository, route, service
```

Frontend packages:

```text
api, component, hook, page, state, style
```

Shared packages:

```text
auth, config, middleware, utils
```

Invalid logs are dropped instead of crashing the app.
