# Affordmed Backend Evaluation

This repo contains my backend evaluation work. I kept the code split by
problem so each part can be run and checked separately.

## What is inside

- `logging_middleware/`
  A small reusable logger with the required `Log(stack, level, package, message)`
  function. It sends logs to the Affordmed evaluation log API.

- `vehicle_maintence_scheduler/`
  Express service for the vehicle maintenance scheduling task. It fetches
  depot and vehicle data from the evaluation service, then uses 0/1 knapsack
  to pick the best set of tasks for a depot's mechanic-hour limit.

- `notifications_app_be/`
  Priority inbox runner for the notification task. It fetches notifications,
  scores them, and keeps the top N items using a fixed-size min heap.

- `notification_system_design.md`
  Notes/design write-up for the notification system stages.

## Before running

The live APIs need a bearer token. Put it in the `.env` files as:

```env
AUTH_TOKEN=your-token-here
PORT=3001
```

The scheduler uses `PORT`. The notification runner only needs `AUTH_TOKEN`.

If the token expires, get a new one from:

```http
POST http://20.207.122.201/evaluation-service/auth
```

## Run the vehicle scheduler

```bash
cd vehicle_maintence_scheduler
npm install
npm start
```

By default it runs on:

```text
http://localhost:3001
```

Useful endpoints:

```text
GET  /healthz
GET  /api/depots
POST /api/schedule
```

Example schedule request:

```json
{
  "depotId": 1
}
```

If `3001` is already busy, change `PORT` in `vehicle_maintence_scheduler/.env`
and use that port in Postman.

## Run the notification priority inbox

```bash
cd notifications_app_be
npm start
```

This calls:

```text
http://20.207.122.201/evaluation-service/notifications
```

and prints the top priority notifications in the terminal.

For an offline sample run:

```bash
npm run demo
```

## Smoke tests

These do not need the live API.

```bash
cd vehicle_maintence_scheduler
node tests/knapsack.smoke.js
```

```bash
cd notifications_app_be
npm test
```

## Upstream APIs used

```text
GET http://20.207.122.201/evaluation-service/depots
GET http://20.207.122.201/evaluation-service/vehicles
GET http://20.207.122.201/evaluation-service/notifications
POST http://20.207.122.201/evaluation-service/logs
```

All protected requests send:

```text
Authorization: Bearer <AUTH_TOKEN>
```

## Notes

I avoided `console.log` inside the application flow because the evaluation
spec asks for logging through the middleware. The standalone runner writes
its final output using `process.stdout.write`, so the result is still visible
without using the built-in logger.

The scheduler keeps the algorithm simple on purpose. Depot hours are small,
so the normal dynamic programming solution for 0/1 knapsack is fast enough
and easier to verify.
