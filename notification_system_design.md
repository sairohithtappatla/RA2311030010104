# Campus Notifications Microservice - System Design

This document covers the design and analysis for a campus notification
platform that delivers real-time updates about Placements, Events, and
Results to students. Each section maps to a stage of the evaluation.

---

## Stage 1

### Core actions the platform must support

A notifications platform needs to handle the full lifecycle of a notification
from a student's point of view:

1. List notifications (paginated, filterable by read state and type).
2. Fetch a single notification.
3. Mark one notification as read / unread.
4. Mark many notifications as read in bulk (e.g. "Mark all as read").
5. Delete (or soft-delete) a notification.
6. Create a notification (server- or admin-initiated).
7. Receive new notifications in real time without polling.

### REST API endpoints

All endpoints are versioned under `/api/v1`. Authentication is assumed to
be handled at the gateway (the test harness states users are
pre-authorised); for completeness the contract still shows a session
identifier in headers so it can be plumbed into a real deployment.

| Method | Path                                       | Purpose                            |
|--------|--------------------------------------------|------------------------------------|
| GET    | `/api/v1/notifications`                    | List notifications for the caller  |
| GET    | `/api/v1/notifications/{id}`               | Fetch a single notification        |
| PATCH  | `/api/v1/notifications/{id}`               | Update flags (e.g. `isRead`)       |
| POST   | `/api/v1/notifications/mark-read`          | Bulk mark-read                     |
| DELETE | `/api/v1/notifications/{id}`               | Soft-delete a notification         |
| POST   | `/api/v1/notifications`                    | Create a notification (admin)      |
| GET    | `/api/v1/notifications/unread-count`       | Cheap header-badge count           |

#### Common request headers

```
Authorization: Bearer <jwt>            // session, validated at the gateway
X-Request-ID: <uuid>                   // for tracing
Content-Type: application/json
Accept: application/json
```

#### `GET /api/v1/notifications`

Query parameters:

- `cursor` (string, optional) - opaque cursor for pagination.
- `limit` (int, optional, default 20, max 100).
- `isRead` (bool, optional) - filter by read state.
- `type` (string, optional) - one of `Placement | Result | Event`.
- `since` (ISO 8601, optional) - only items newer than this timestamp.

Response `200`:

```json
{
  "data": [
    {
      "id": "b283218f-ea5a-4b7c-93a9-1f2f240464b0",
      "studentId": 1042,
      "type": "Placement",
      "title": "CSX Corporation hiring",
      "message": "Apply by Friday",
      "isRead": false,
      "createdAt": "2026-04-22T17:51:18Z",
      "metadata": { "company": "CSX", "deadline": "2026-04-26" }
    }
  ],
  "page": {
    "nextCursor": "eyJ0cyI6MTcx...",
    "hasMore": true,
    "limit": 20
  }
}
```

Cursor pagination is preferred over offset/limit: it stays correct under
high write load (offsets shift when new rows are inserted) and the cursor
can be opaque server state, which is a future-proof boundary.

#### `GET /api/v1/notifications/{id}`

Response `200`: a single notification object as above.
Response `404`: when the id does not belong to the caller.

#### `PATCH /api/v1/notifications/{id}`

Request:
```json
{ "isRead": true }
```
Response `200`: the updated notification. Idempotent.

#### `POST /api/v1/notifications/mark-read`

Request:
```json
{ "ids": ["b283218f-...", "d146095a-..."] }
```
Response `200`:
```json
{ "updated": 2 }
```

Or, to mark all unread as read:
```json
{ "all": true }
```

#### `DELETE /api/v1/notifications/{id}`

Soft delete. Response `204` on success.

#### `POST /api/v1/notifications`  (admin)

Request:
```json
{
  "studentIds": [1042, 1043, 1044],   // or "audience": "all"
  "type": "Placement",
  "title": "CSX Corporation hiring",
  "message": "Apply by Friday",
  "metadata": { "company": "CSX" }
}
```

Response `202 Accepted`:
```json
{ "jobId": "fanout-9f3...", "queued": 3 }
```

Why `202` and not `201`? At placement-season scale (50,000 students) the
fan-out is asynchronous - see Stage 5.

#### `GET /api/v1/notifications/unread-count`

Cheap, cache-friendly badge count for the bell icon:
```json
{ "unread": 12 }
```

### Real-time delivery

Three sensible options, listed by fit-for-purpose:

| Mechanism | Direction         | Best for                                | Tradeoff                                  |
|-----------|-------------------|------------------------------------------|-------------------------------------------|
| WebSocket | bidirectional     | Heavy interactivity (chat-like UX)       | Overkill for one-way notifications        |
| SSE       | server -> client  | One-way streaming, simple, HTTP-friendly | No native binary, limited browser conns   |
| Web Push  | server -> client  | Background / closed-tab delivery         | Requires service worker + VAPID keys      |

**Recommendation: SSE for in-app, Web Push for background.**

SSE fits the problem: notifications travel server -> client only, the
protocol is plain HTTP (no proxy gymnastics, easy to load-balance), and
browsers reconnect automatically. WebSocket is reserved for a future use
case if the inbox ever needs typing indicators or collaborative reads.

```
GET /api/v1/notifications/stream
Accept: text/event-stream
Authorization: Bearer <jwt>
```

Server pushes:
```
event: notification
data: { "id": "...", "type": "Placement", "title": "...", ... }

event: read-update
data: { "ids": ["..."] , "isRead": true }
```

When the tab is in the background, the server falls back to **Web Push**
via VAPID so the user still gets a system-tray notification.

### JSON schema (notification object)

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "Notification",
  "type": "object",
  "required": ["id", "studentId", "type", "title", "isRead", "createdAt"],
  "properties": {
    "id":         { "type": "string", "format": "uuid" },
    "studentId":  { "type": "integer", "minimum": 1 },
    "type":       { "type": "string", "enum": ["Placement", "Result", "Event"] },
    "title":      { "type": "string", "maxLength": 200 },
    "message":    { "type": "string", "maxLength": 2000 },
    "isRead":     { "type": "boolean" },
    "createdAt":  { "type": "string", "format": "date-time" },
    "readAt":     { "type": ["string", "null"], "format": "date-time" },
    "metadata":   { "type": "object" }
  }
}
```

### Standard error response

```json
{
  "error": {
    "code": "NOTIFICATION_NOT_FOUND",
    "message": "Notification with id ... was not found",
    "requestId": "req-9f3a..."
  }
}
```

---

## Stage 2

### Storage choice

**A relational database (PostgreSQL).**

Reasons:

1. **Strong consistency on the critical path.** When a student opens the
   app and marks a notification as read, the change must immediately
   reflect in the unread badge. RDBMS transactions and read-after-write
   semantics give us this for free.
2. **Composite indexing.** The hot query is `(studentId, isRead,
   createdAt DESC)`. PostgreSQL handles compound B-tree indexes with
   ordered keys natively (see Stage 3).
3. **Bounded data shape.** A notification has a fixed schema with very
   little nesting; no need for the schema flexibility a document store
   provides.
4. **Operational maturity.** Backups, point-in-time recovery, replication,
   and pooling tools (PgBouncer) are well understood.

A document store (MongoDB) would also work, but the absence of cross-row
transactions on common deployments and the cost of secondary indexes at
scale are real tradeoffs we don't need to make for a notifications inbox.

### Schema

```sql
CREATE TYPE notification_type AS ENUM ('Placement', 'Result', 'Event');

CREATE TABLE students (
  student_id      BIGSERIAL PRIMARY KEY,
  email           TEXT UNIQUE NOT NULL,
  full_name       TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id      BIGINT NOT NULL REFERENCES students(student_id),
  notification_type notification_type NOT NULL,
  title           TEXT NOT NULL,
  message         TEXT,
  metadata        JSONB,
  is_read         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at         TIMESTAMPTZ,
  deleted_at      TIMESTAMPTZ                       -- soft delete
);

-- The hot path: "give me my unread notifications, newest first".
CREATE INDEX idx_notifications_inbox
  ON notifications (student_id, is_read, created_at DESC)
  WHERE deleted_at IS NULL;

-- Backfill / admin queries by type+time (Stage 3 query 2).
CREATE INDEX idx_notifications_type_created
  ON notifications (notification_type, created_at DESC)
  WHERE deleted_at IS NULL;
```

### Problems that arise as data grows

| Problem                                     | Mitigation                                                       |
|---------------------------------------------|------------------------------------------------------------------|
| Single-table size becomes massive           | **Time-based partitioning** (e.g. monthly partitions) - keeps     |
|                                             |  active partition small and cheap to vacuum.                      |
| Reads dwarf writes                          | **Read replicas** behind the API; routing decided at the         |
|                                             |  service layer (see Stage 4).                                    |
| Hot rows on bulk mark-read                  | Use `UPDATE ... WHERE id = ANY($1)` and avoid per-row updates.   |
| Index write amplification                   | Stick to a small, well-chosen set of indexes - never "index      |
|                                             |  every column" (see Stage 3).                                    |
| Unread count expensive on big inboxes       | Maintain a denormalised counter table updated by a trigger or    |
|                                             |  the application on insert/read.                                 |
| Old notifications never cleaned             | TTL job that drops partitions older than N months.               |

### Sample queries for the Stage 1 APIs

`GET /api/v1/notifications?isRead=false&limit=20`:
```sql
SELECT id, notification_type, title, message, is_read, created_at, metadata
FROM notifications
WHERE student_id = $1
  AND is_read = FALSE
  AND deleted_at IS NULL
ORDER BY created_at DESC
LIMIT 20;
```

`PATCH /api/v1/notifications/{id}` with `{ "isRead": true }`:
```sql
UPDATE notifications
SET is_read = TRUE, read_at = NOW()
WHERE id = $1
  AND student_id = $2;            -- guards against cross-student access
```

`POST /api/v1/notifications/mark-read` with `{ ids: [...] }`:
```sql
UPDATE notifications
SET is_read = TRUE, read_at = NOW()
WHERE student_id = $1
  AND id = ANY($2::uuid[]);
```

`POST /api/v1/notifications` (single student):
```sql
INSERT INTO notifications (student_id, notification_type, title, message, metadata)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, created_at;
```

`GET /api/v1/notifications/unread-count`:
```sql
SELECT COUNT(*) FROM notifications
WHERE student_id = $1 AND is_read = FALSE AND deleted_at IS NULL;
-- (or read from a denormalised counter for O(1).)
```

---

## Stage 3

### The slow query

```sql
SELECT * FROM notifications
WHERE studentID = 1042 AND isRead = false
ORDER BY createdAt DESC;
```

### Is it accurate?

Functionally yes - it returns every unread notification for student 1042
sorted by recency. But for a production inbox it has three problems even
before we discuss performance:

1. `SELECT *` ships every column over the wire, including potentially
   large `metadata` blobs the inbox screen does not need.
2. There is no `LIMIT`. The inbox should be paginated; an unbounded
   query can return thousands of rows on a stale account.
3. There is no soft-delete filter (`deleted_at IS NULL`). Deleted
   notifications would resurface.

### Why is it slow at 50k students / 5M rows?

With no covering index, PostgreSQL has to choose between:

- **Sequential scan** of the entire 5M-row table, filtering rows where
  `student_id = 1042 AND is_read = false`. At ~5M rows that's a multi-
  second I/O bound operation.
- A **single-column index on `student_id`**, which finds ~100 candidate
  rows for the student, but then must **fetch each row from heap** to
  evaluate `is_read`, **sort all of them in memory** by `created_at`,
  and only then return - i.e. random I/O plus an extra sort step.
- A **single-column index on `created_at`**, which would scan the
  newest-first index and discard 99.998% of rows because they belong to
  other students. Useless.

Either way: lots of random heap fetches and a sort the planner cannot
satisfy from the index.

### What I would change

Add a **composite index** that covers all three predicates in the right
order, with `created_at` declared `DESC` so the planner can satisfy
`ORDER BY ... DESC LIMIT n` directly from the index without sorting:

```sql
CREATE INDEX idx_notifications_inbox
  ON notifications (student_id, is_read, created_at DESC)
  WHERE deleted_at IS NULL;
```

And rewrite the query:

```sql
SELECT id, notification_type, title, message, is_read, created_at
FROM notifications
WHERE student_id = 1042
  AND is_read = FALSE
  AND deleted_at IS NULL
ORDER BY created_at DESC
LIMIT 20;
```

#### Cost change

- Before: O(N) where N = 5,000,000 rows (sequential scan) plus an
  in-memory sort. Real-world: hundreds of ms to multiple seconds, very
  spiky under load.
- After: O(log N + k) where k = LIMIT (20). The index leads directly to
  the student's slice, walks 20 already-ordered entries, returns. Real-
  world: sub-millisecond on a warm cache.

The composite index also avoids the heap fetch on the sort columns;
since the index is partial (`WHERE deleted_at IS NULL`) it stays small.

### Should we add an index on every column?

**No.** The advice is well-meant but actively harmful.

| Cost                  | What happens                                                                |
|-----------------------|------------------------------------------------------------------------------|
| **Write amplification** | Every `INSERT`/`UPDATE` must update every relevant index. With 8 indexes   |
|                       | on a wide table, a single write becomes 8x more expensive.                  |
| **Storage**           | Each index materialises its keys plus row pointers. On a 5M-row table this   |
|                       | is gigabytes per index.                                                     |
| **Vacuum / bloat**    | More indexes -> more bloat and slower autovacuum, leading to runtime stalls. |
| **Planner confusion** | The optimiser can pick a sub-optimal index when many overlap; debugging     |
|                       | "why is the planner choosing this index" is a real time sink.               |
| **Cache pressure**    | Indexes compete with table heap for the buffer pool; the wrong indexes evict |
|                       | useful pages.                                                               |

Indexes should be built in response to **measured** query patterns,
not "just in case". A compact set of well-chosen composite indexes
(2-4 on this table) outperforms a sprawl of single-column indexes.

### Query for placement notifications in the last 7 days

```sql
SELECT id, student_id, title, message, created_at
FROM notifications
WHERE notification_type = 'Placement'
  AND created_at >= NOW() - INTERVAL '7 days'
  AND deleted_at IS NULL
ORDER BY created_at DESC;
```

This is satisfied by `idx_notifications_type_created` defined in Stage 2.

---

## Stage 4

### Problem

Every page load triggers a notifications fetch. With many concurrent
students that translates 1:1 into DB round-trips. The DB becomes the
bottleneck even though notification reads are mostly idempotent and the
data is highly cacheable.

### Strategies (in priority order)

#### 1. Cache the inbox per-user (Redis)

Cache key: `inbox:{studentId}:p{cursor}`. TTL: short (30-120s) to keep
data fresh. On write (`POST /notifications` or `PATCH /.../mark-read`),
invalidate the per-user cache entries.

- **Pro**: One DB hit per cold cache, then memory-speed reads. Easy 10-50x
  reduction in DB QPS.
- **Con**: Stale reads within the TTL. Cache invalidation logic must be
  carefully tied to writes or users see "ghost" unread badges.

#### 2. Cache the unread count separately

The badge count is the most-fetched value. Store it as a single integer
key (`unread:{studentId}`) and decrement/increment on writes.

- **Pro**: O(1) on the hot path; eliminates the most expensive
  aggregation.
- **Con**: Requires invalidation on every read/unread/create. Use a
  stored procedure or trigger to keep DB and cache aligned.

#### 3. Push instead of pull

Make the badge & inbox **subscribe** via SSE so they don't poll. Page-load
fetches are still required for a cold open, but background re-fetches
disappear entirely.

- **Pro**: DB load is now proportional to *new notifications*, not page
  views.
- **Con**: Stateful connections to manage; needs sticky routing or a
  pub/sub fan-out (Redis pub/sub, NATS, Kafka).

#### 4. Read replicas

Route inbox reads to a read replica; writes still go to the primary.

- **Pro**: Horizontal read scaling.
- **Con**: Replication lag means a user may briefly see a stale state
  after marking-as-read. Mitigate by routing **the originating user's**
  reads to the primary for a few seconds after a write ("read-your-own-
  writes" routing).

#### 5. Pagination + tighter response

Already covered in Stage 1 (cursor + `LIMIT 20`). Combined with a
`SELECT` that excludes the JSONB `metadata` column unless explicitly
asked for, this trims the wire format dramatically.

- **Pro**: Cheaper queries, smaller responses.
- **Con**: None really - this is just hygiene.

#### 6. Aggregated denormalised counters

Maintain `student_notification_summary(student_id, unread_count,
last_notification_at)` updated by triggers. The badge count and "you have
new notifications" indicator both read from this 1-row-per-student table.

- **Pro**: Constant-time aggregations.
- **Con**: Trigger complexity; risk of drift if direct DB writes bypass
  the trigger - use this only when the DB is the only writer.

#### 7. CDN / HTTP caching for static-ish responses

`Cache-Control: private, max-age=30` on the list response with `ETag`
support lets the **browser** skip the request entirely on quick re-loads.

- **Pro**: Free; client-side only.
- **Con**: Won't help across devices or when invalidation must be
  immediate (e.g. mark-as-read flips a badge instantly).

### Recommended layering

```
[Client] -- ETag/Cache-Control --> [API Gateway]
                                       |
                              [Notification API]
                              /        |        \
                        [Redis]   [Read replicas] [SSE pub/sub]
                                       |
                                [Postgres primary]
```

The combined effect is that the only DB hits are: notification creates,
marks-read, and cold-cache reads. Page-load reads are served from Redis
or pushed via SSE.

---

## Stage 5

### Shortcomings of the naive `notify_all`

```python
function notify_all(student_ids, message):
  for student_id in student_ids:
    send_email(student_id, message)
    save_to_db(student_id, message)
    push_to_app(student_id, message)
```

1. **Sequential.** 50,000 iterations, each making blocking I/O. Even at
   100ms per student that's ~83 minutes wall-clock.
2. **No retries.** A transient SMTP / DB / push failure permanently loses
   a student's notification.
3. **Partial failure semantics are wrong.** If `send_email` raises after
   200 students, the loop dies; students 200-49,999 get nothing,
   the first 200 *got an email but no DB row* (if email runs first).
4. **Three side effects coupled into one call.** A flaky email provider
   blocks the in-app push too. The DB write (the source of truth) is held
   up by an unrelated network partition.
5. **No idempotency.** Restarting the loop double-sends to the first 200.
6. **No back-pressure.** A 50k burst against the email provider will
   trigger their rate limiter; we don't notice until the run is half-done.
7. **Logs report failure, but the user has no recovery path.** "200
   failed" is observability without action.
8. **No audit trail.** We can't tell *which* 200 failed.

### What now? (handling the 200 failures)

First, *don't replay the entire batch* - that double-sends to the 49,800
who succeeded. Instead:

1. The DB row should already exist for every student (the DB write should
   precede or be decoupled from email - see below). The in-app
   notification is therefore not lost; only the email channel failed.
2. Identify the 200 failures from the queue's dead-letter queue (DLQ)
   or a per-message status table.
3. Replay only those 200 through the email worker, with the same
   idempotency key so a retry cannot duplicate the email.
4. If the failures were due to a provider outage, raise the worker's
   backoff and let retries drain naturally.

### Should DB-save and email happen together?

**No.** Decouple them.

The DB write **is the source of truth**: as long as a row exists for the
student, the in-app inbox is correct and the email can be regenerated and
re-sent later. If the two are coupled in the same critical path, an email
provider outage prevents the in-app notification from appearing - the
worse failure mode for the student.

Pattern: write the DB row *first* (synchronously, transactionally), then
publish a message to a queue that fans out to {email worker, push worker}.
Each consumer is independent; the email provider being down does not
affect the push provider.

### Redesigned architecture

```
        +----------------+
HR  --> | Notify-All API |  (validates + enqueues a fan-out job)
        +-------+--------+
                |
                v
        +-----------------+
        | Fan-Out Worker  |  (chunks 50k students into batches of ~500)
        +--+----+----+----+
           |    |    |
           v    v    v
   [DB Bulk Inserter]  --> writes 50k rows to Postgres in batches (one TX
                            per batch, with idempotency on (job_id, student_id))
           |
           v
   [Notification Queue]   <-- one message per (student_id, channel)
           |
   +-------+-----------+----------------+
   |                   |                |
   v                   v                v
 [Email Worker]   [Push Worker]   [SSE Publisher]
   |                   |                |
   v                   v                v
 [Email API]      [APNs/FCM]      [Connected SSE client]
```

Key properties:

- **Bulk DB write first.** Source of truth lands fast and atomically per
  batch.
- **Per-channel queues.** Email failures don't slow push.
- **Idempotency keys.** Each queue message carries a unique `(job_id,
  student_id, channel)` id; workers reject replays.
- **Retry with exponential backoff + jitter.** Failed messages go back
  on the queue with increasing delay; after N attempts they land on the
  DLQ for manual or automated replay.
- **Concurrency caps.** The email worker pool size is sized to stay below
  the provider's rate limit so we don't self-DDoS them.
- **Observability.** Every stage emits structured logs via the shared
  `Log()` middleware, and a `notifications_jobs` table tracks per-job
  status (`queued`, `db_written`, `emails_sent`, `failed`) for the HR
  dashboard.

### Revised pseudocode

```python
# Producer side: HR clicks "Notify All"
function notify_all(student_ids, message, type):
    job_id = uuid()
    persist_job(job_id, total = len(student_ids), message, type)
    enqueue("fanout-jobs", { job_id, message, type, student_ids })
    return 202, { job_id }


# Fan-out worker - receives the job, chunks it, drives the DB write
on message from "fanout-jobs" as job:
    for batch in chunk(job.student_ids, size = 500):
        with db.transaction():                       # one TX per batch
            db.insert_many("notifications",
                rows = [(job.job_id, sid, job.message, job.type) for sid in batch],
                on_conflict_do_nothing = ("job_id", "student_id"))   # idempotent
        for sid in batch:
            enqueue("emails",  { job_id, sid, message })
            enqueue("pushes",  { job_id, sid, message })
            enqueue("sse",     { job_id, sid, message })
    update_job_status(job.job_id, "db_written")


# Email worker - one of N consumer instances
on message from "emails" as msg:
    if email_already_sent(msg.job_id, msg.sid):       # idempotency check
        ack(msg); return
    try:
        email_provider.send(msg.sid, msg.message)
        record_email_sent(msg.job_id, msg.sid)
        ack(msg)
    except RateLimited:
        nack(msg, retry_after = 30s)                  # let the queue back off
    except TransientError as e:
        if msg.attempts < 5:
            nack(msg, retry_after = backoff(msg.attempts))
        else:
            move_to_dlq(msg, reason = e)
    except PermanentError as e:                       # bad address, unsubscribe
        record_email_failed_permanent(msg.job_id, msg.sid, e)
        ack(msg)                                      # don't retry


# Push and SSE workers follow the same shape as the email worker.

# Replay-the-failures workflow
function replay_dlq(job_id):
    for msg in dlq.iter(job_id):
        msg.attempts = 0
        enqueue("emails", msg)
```

### Why this is correct

- **Reliable**: every notification is durable in the DB before any side
  effect can fail; failed sends can be replayed without losing or
  duplicating the in-app state.
- **Fast**: bulk DB inserts and parallel workers replace a 50k sequential
  loop. End-to-end completion is measured in seconds, not minutes.
- **Decoupled**: email provider outage cannot break in-app delivery.
- **Observable**: per-stage logs and a `notifications_jobs` row tell HR
  exactly how the job is progressing.

---

## Stage 6

### Goal

Show students a "Priority Inbox" that always surfaces the **top N** most
important unread notifications. Priority is a function of two signals:

- **Type weight** - Placement > Result > Event.
- **Recency** - more recent = higher.

### Approach

A single number `priority` is computed per notification:

```
priority = typeWeight + recencyScore

typeWeight     Placement = 100, Result = 50, Event = 20
recencyScore   in [0, 50], decaying exponentially with age (24h half-life)
```

The type-weight gap is wide enough that a Placement notification from
yesterday outranks an Event from a minute ago - which matches the spec's
explicit ordering "Placement > Result > Event" - but recency still
breaks ties between same-type notifications.

### Why a min-heap of size N?

- **Streaming-friendly.** New notifications keep arriving. We need to
  ingest each one in better-than-O(N) time.
- **A min-heap holds the top-N**. The smallest-priority entry sits at
  the root. When a new notification comes in:
  - If the heap has fewer than `N` items, push it: `O(log N)`.
  - Otherwise compare its priority to the root in `O(1)`.
    - If smaller-or-equal: discard (it cannot beat the worst current
      member).
    - If greater: replace the root and sift down: `O(log N)`.
- **Bounded memory.** Even with millions of notifications streaming in,
  we keep exactly `N` in the heap.

Total cost to process a stream of `M` notifications: **`O(M log N)`**.
For `M = 10^6` and `N = 10`, that's only ~3.3M heap operations -
comfortably real-time.

Compare to alternatives:
- **Full sort**: `O(M log M)` per refresh, plus we materialise the full
  list every time.
- **Linear scan keeping N candidates as an unsorted array**: `O(M * N)`
  with constant-factor wins only at very small N.

### Maintaining top-N efficiently as new notifications arrive

The same `PriorityInbox.offer(notification)` method handles both seeding
(initial bulk load) and live updates (one push at a time over SSE). For
each arrival:

```
priority = priorityOf(notification, now)
if heap.size < N:
    heap.push({priority, notification})
elif priority > heap.peek().priority:
    heap.replaceRoot({priority, notification})
# else: ignore - cannot beat the worst current member
```

To render the top-N to the user we walk a **copy** of the heap, popping
the smallest each time and reversing the resulting list - that gives
descending priority without disturbing the live heap.

### Code

The runnable implementation lives in
`notifications_microservice/src/`:

- `services/priority.js` - the `priorityOf()` scoring function.
- `utils/MinHeap.js` - a generic binary min-heap (built from scratch -
  no external libraries).
- `services/PriorityInbox.js` - the fixed-size heap wrapper.
- `services/notificationsService.js` - upstream fetcher.
- `priorityInbox.run.js` - the entry point.

To run against the live evaluation API:

```bash
cd notifications_microservice
AUTH_TOKEN=<your-token> node src/priorityInbox.run.js 10
```

Or to demo offline using the spec's sample notifications:

```bash
cd notifications_microservice
node tests/priorityInbox.demo.js 10
```

Reference output (from the offline demo, with 8 sample notifications):

```
Priority Inbox - top 8 of 8 sample notifications
   1.  [Placement ] CSX Corporation       2026-04-22 17:51:18   priority= 149.98
   2.  [Result    ] mid-sem               2026-04-22 17:51:30   priority=  99.99
   3.  [Result    ] mid-sem               2026-04-22 17:50:54   priority=  99.97
   4.  [Result    ] project-review        2026-04-22 17:50:42   priority=  99.97
   5.  [Result    ] external              2026-04-22 17:50:30   priority=  99.96
   6.  [Result    ] project-review        2026-04-22 17:50:18   priority=  99.96
   7.  [Event     ] farewell              2026-04-22 17:51:06   priority=  69.98
   8.  [Event     ] tech-fest             2026-04-22 17:50:06   priority=  69.95
```

The single Placement leads, the five Results follow ordered by recency,
and the two Events come last - exactly the priority order the spec
requires.

### Screenshot

Output screenshot from the run is committed under
`notifications_microservice/screenshots/`.
