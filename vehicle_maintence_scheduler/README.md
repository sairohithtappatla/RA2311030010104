# Vehicle Maintenance Scheduler

This is the API for the vehicle scheduling task. It gets depot hours and
vehicle jobs from the evaluation service, then picks the best jobs using
0/1 knapsack.

In this problem:

- `Duration` is the weight
- `Impact` is the value
- `MechanicHours` is the capacity

## Run

```bash
npm install
npm start
```

Default URL:

```text
http://localhost:3001
```

Set these in `.env`:

```env
AUTH_TOKEN=your-token
PORT=3001
```

## Endpoints

```text
GET  /healthz
GET  /api/depots
POST /api/schedule
```

Schedule body:

```json
{
  "depotId": 1
}
```

The response gives the selected task IDs, total impact, total duration,
and solve time.

## Test

```bash
node tests/knapsack.smoke.js
```

## Note

All app logs go through the shared logging middleware. I did not use
`console.log` in the service flow.
