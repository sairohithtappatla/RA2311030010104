/**
 * PriorityInbox - fixed-size min-heap that maintains the top-N highest
 * priority notifications as new ones stream in.
 *
 * Why a min-heap of size N (instead of, say, sorting everything)?
 *   - O(log N) per insert vs O(M log M) for a full sort.
 *   - Bounded memory: even if millions of notifications stream in, we keep
 *     exactly N in the heap.
 *   - The smallest-priority element sits at the root, so when a new
 *     notification arrives we can compare it against the root in O(1) and
 *     either skip it (heap unchanged) or replace the root and sift down
 *     in O(log N).
 *
 * Total cost to process a stream of M notifications: O(M log N).
 */
'use strict';

const { MinHeap } = require('../utils/MinHeap');
const { priorityOf } = require('./priority');

class PriorityInbox {
  /**
   * @param {number} capacity  the "N" in top-N
   * @param {() => number} [clock]  injectable clock for deterministic tests
   */
  constructor(capacity, clock = () => Date.now()) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error('capacity must be a positive integer');
    }
    this._capacity = capacity;
    this._clock = clock;
    // Min-heap ordered by priority ascending - the *lowest* priority sits
    // on top so it's the cheapest entry to evict.
    this._heap = new MinHeap((a, b) => a.priority - b.priority);
  }

  /**
   * Offer a new notification to the inbox. Returns true if it made it in.
   *
   * @param {{ID: string, Type: string, Message: string, Timestamp: string}} notification
   */
  offer(notification) {
    const priority = priorityOf(notification, this._clock());
    const entry = { priority, notification };

    if (this._heap.size < this._capacity) {
      this._heap.push(entry);
      return true;
    }

    // Heap is full. If this entry beats the worst current entry, evict it.
    const worst = this._heap.peek();
    if (priority > worst.priority) {
      this._heap.replaceRoot(entry);
      return true;
    }
    return false;
  }

  /**
   * Bulk feed - useful when seeding the inbox from an initial fetch.
   */
  offerAll(notifications) {
    for (const n of notifications) this.offer(n);
  }

  /**
   * Return the current top-N as a plain array sorted by priority desc.
   */
  toSortedList() {
    const sorted = this._heap.toSortedArray(true); // desc by priority
    return sorted.map((entry) => ({
      ID: entry.notification.ID,
      Type: entry.notification.Type,
      Message: entry.notification.Message,
      Timestamp: entry.notification.Timestamp,
      priority: Number(entry.priority.toFixed(2)),
    }));
  }

  get size() { return this._heap.size; }
  get capacity() { return this._capacity; }
}

module.exports = { PriorityInbox };
