/**
 * Offline smoke test for the priority inbox using the sample notifications
 * from the spec. Verifies that:
 *   - Placement notifications outrank Result notifications outrank Events
 *     when timestamps are similar.
 *   - The min-heap correctly maintains exactly top-N entries.
 *   - O(log N) replaceRoot path is exercised.
 */
'use strict';

const { PriorityInbox } = require('../src/services/PriorityInbox');
const { priorityOf } = require('../src/services/priority');

const sample = [
  { ID: 'd146095a-0d86-4a34-9e69-3900a14576bc', Type: 'Result',    Message: 'mid-sem',         Timestamp: '2026-04-22 17:51:30' },
  { ID: 'b283218f-ea5a-4b7c-93a9-1f2f240464b0', Type: 'Placement', Message: 'CSX Corporation', Timestamp: '2026-04-22 17:51:18' },
  { ID: '81589ada-0ad3-4f77-9554-f52fb558e09d', Type: 'Event',     Message: 'farewell',        Timestamp: '2026-04-22 17:51:06' },
  { ID: 'eaes513a-142b-4bbc-8678-eefec65e1ede', Type: 'Result',    Message: 'mid-sem',         Timestamp: '2026-04-22 17:50:54' },
  { ID: 'ea836726-c25e-4f21-a72f-544a6af8a37f', Type: 'Result',    Message: 'project-review',  Timestamp: '2026-04-22 17:50:42' },
  { ID: '003fcb42-bfc6-47f7-bb00-be228f6b0d2c', Type: 'Result',    Message: 'external',        Timestamp: '2026-04-22 17:50:30' },
  { ID: 'e5c4ff20-31bf-4d40-8f02-72fda59e8918', Type: 'Result',    Message: 'project-review',  Timestamp: '2026-04-22 17:50:18' },
  { ID: '1cfce5ee-ad37-4894-8946-d707627176a5', Type: 'Event',     Message: 'tech-fest',       Timestamp: '2026-04-22 17:50:06' },
];

// Pin the clock to just after the latest timestamp so all notifications
// have similar (small) ages and the type-weight dominates.
const FIXED_NOW = Date.parse('2026-04-22T17:52:00Z');

const inbox = new PriorityInbox(5, () => FIXED_NOW);
inbox.offerAll(sample);

const top = inbox.toSortedList();
process.stdout.write('Top 5 (capacity 5, 8 candidates):\n');
top.forEach((t, i) => {
  process.stdout.write(`  ${i + 1}. ${t.Type.padEnd(10)} ${t.Timestamp}  priority=${t.priority}\n`);
});

// Sanity 1: highest entry must be the single Placement.
if (top[0].Type !== 'Placement') {
  process.stdout.write('FAIL: Placement should be #1\n');
  process.exit(1);
}
// Sanity 2: events should NOT crowd out results.
const types = top.map(t => t.Type);
if (types.filter(t => t === 'Event').length > 0 && types.filter(t => t === 'Result').length < 4) {
  process.stdout.write('FAIL: Events crowded out Results\n');
  process.exit(1);
}
// Sanity 3: capacity is respected.
if (top.length !== 5) {
  process.stdout.write(`FAIL: expected 5 results, got ${top.length}\n`);
  process.exit(1);
}
// Sanity 4: priority should be monotonically non-increasing.
for (let i = 1; i < top.length; i++) {
  if (top[i - 1].priority < top[i].priority) {
    process.stdout.write('FAIL: results not sorted by priority desc\n');
    process.exit(1);
  }
}

// Stress test with many entries to exercise replaceRoot path.
const stress = new PriorityInbox(10, () => FIXED_NOW);
for (let i = 0; i < 1000; i++) {
  stress.offer({
    ID: `synthetic-${i}`,
    Type: i % 3 === 0 ? 'Placement' : i % 3 === 1 ? 'Result' : 'Event',
    Message: `msg-${i}`,
    // spread ages across the last week
    Timestamp: new Date(FIXED_NOW - i * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19),
  });
}
const stressTop = stress.toSortedList();
if (stressTop.length !== 10) {
  process.stdout.write(`FAIL: stress test expected 10, got ${stressTop.length}\n`);
  process.exit(1);
}
// Top of stress should be a Placement (since they have highest type weight).
if (stressTop[0].Type !== 'Placement') {
  process.stdout.write('FAIL: stress test top entry should be Placement\n');
  process.exit(1);
}

process.stdout.write('\nOK\n');
