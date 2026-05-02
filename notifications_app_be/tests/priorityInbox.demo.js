#!/usr/bin/env node
/**
 * Demo runner - same logic as src/priorityInbox.run.js but uses the spec's
 * sample notifications so it can be run without network access. Useful
 * for generating reference output / a screenshot prior to test-day.
 */
'use strict';

const { PriorityInbox } = require('../src/services/PriorityInbox');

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

function out(line = '') { process.stdout.write(line + '\n'); }

const FIXED_NOW = Date.parse('2026-04-22T17:52:00Z');
const n = Number(process.argv[2]) || 10;
const cap = Math.min(n, sample.length);

const inbox = new PriorityInbox(cap, () => FIXED_NOW);
sample.forEach(s => inbox.offer(s));
const top = inbox.toSortedList();

out('');
out(`Priority Inbox (offline demo) - top ${cap} of ${sample.length} sample notifications`);
out('-'.repeat(110));
top.forEach((item, i) => {
  const idShort = item.ID.slice(0, 8);
  const type = item.Type.padEnd(10);
  const msg = item.Message.padEnd(20);
  const pri = item.priority.toFixed(2).padStart(7);
  out(`  ${String(i + 1).padStart(2)}.  [${type}] ${msg}  ${item.Timestamp}   priority=${pri}  id=${idShort}`);
});
out('-'.repeat(110));
out('');
const counts = top.reduce((acc, x) => { acc[x.Type] = (acc[x.Type] || 0) + 1; return acc; }, {});
out(`By type:  ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')}`);
