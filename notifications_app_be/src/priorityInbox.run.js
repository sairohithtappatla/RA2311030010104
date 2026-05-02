#!/usr/bin/env node
/**
 * Stage 6 - Priority Inbox runner.
 *
 * Fetches notifications from the evaluation service, feeds them into a
 * fixed-size min-heap of capacity N (default 10), and prints the resulting
 * top-N sorted by priority descending.
 *
 * Usage:
 *   AUTH_TOKEN=<token> node src/priorityInbox.run.js [N]
 *
 * Per spec: this is real, runnable code (not pseudocode). Output is via
 * process.stdout.write rather than console.log so that the "no console
 * logger" rule is honoured even in this stand-alone script.
 */
'use strict';

const { Log } = require('../../logging_middleware/src');
const { fetchNotifications } = require('./services/notificationsService');
const { PriorityInbox } = require('./services/PriorityInbox');

function out(line = '') {
  process.stdout.write(line + '\n');
}

function formatRow(rank, item) {
  const idShort = item.ID.slice(0, 8);
  const type = item.Type.padEnd(10);
  const msg = item.Message.padEnd(20);
  const ts = item.Timestamp;
  const pri = item.priority.toFixed(2).padStart(7);
  return `  ${String(rank).padStart(2)}.  [${type}] ${msg}  ${ts}   priority=${pri}  id=${idShort}`;
}

async function main() {
  const n = Number(process.argv[2]) || 10;

  await Log('backend', 'info', 'controller',
    `priority inbox runner starting with capacity N=${n}`);

  let notifications;
  try {
    notifications = await fetchNotifications();
  } catch (err) {
    await Log('backend', 'fatal', 'controller',
      `cannot continue without upstream notifications: ${err.message}`);
    out(`ERROR: failed to fetch notifications: ${err.message}`);
    process.exit(1);
  }

  // Build the inbox. We feed via offer() one-by-one to demonstrate that the
  // streaming-friendly API works correctly - in production the same loop
  // would sit behind a websocket/SSE message handler so that each new
  // arrival is processed in O(log N).
  const inbox = new PriorityInbox(n);
  for (const note of notifications) {
    inbox.offer(note);
  }

  await Log('backend', 'info', 'controller',
    `top-${n} computed from ${notifications.length} notifications`);

  const top = inbox.toSortedList();

  out('');
  out(`Priority Inbox - top ${n} of ${notifications.length} notifications`);
  out('-'.repeat(110));
  top.forEach((item, i) => out(formatRow(i + 1, item)));
  out('-'.repeat(110));
  out('');

  // Quick distribution summary so the caller can sanity-check the result.
  const counts = top.reduce((acc, n) => {
    acc[n.Type] = (acc[n.Type] || 0) + 1;
    return acc;
  }, {});
  out(`By type:  ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')}`);
}

main().catch(async (err) => {
  await Log('backend', 'fatal', 'controller',
    `unhandled error in priority inbox runner: ${err.message}`);
  out(`FATAL: ${err.message}`);
  process.exit(1);
});
