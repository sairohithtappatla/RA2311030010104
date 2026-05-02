/**
 * Generic binary min-heap.
 *
 * Used by the priority-inbox feature to maintain the top-N notifications
 * efficiently as new notifications stream in. The heap stores at most N
 * elements; the smallest priority sits at the root so it can be replaced
 * in O(log N) when a higher-priority notification arrives.
 *
 * The comparator returns a negative number when `a` should sort before
 * `b` (i.e. `a` has lower priority for a min-heap of priority scores).
 *
 * Note: implemented from scratch to satisfy the spec's "no external
 * libraries for the algorithms themselves" rule.
 */
'use strict';

class MinHeap {
  /**
   * @param {(a, b) => number} comparator
   */
  constructor(comparator) {
    this._data = [];
    this._cmp = comparator;
  }

  get size() { return this._data.length; }

  peek() { return this._data[0]; }

  push(item) {
    this._data.push(item);
    this._siftUp(this._data.length - 1);
  }

  pop() {
    if (this._data.length === 0) return undefined;
    const top = this._data[0];
    const last = this._data.pop();
    if (this._data.length > 0) {
      this._data[0] = last;
      this._siftDown(0);
    }
    return top;
  }

  /**
   * Replace the root with `item` and re-heapify. Cheaper than pop+push
   * because it avoids one of the two log-N adjustments.
   */
  replaceRoot(item) {
    this._data[0] = item;
    this._siftDown(0);
  }

  toSortedArray(descending = true) {
    // Make a shallow copy then drain via pop. Pop returns smallest first,
    // so we reverse to get descending order.
    const copy = new MinHeap(this._cmp);
    copy._data = [...this._data];
    const out = [];
    while (copy.size > 0) out.push(copy.pop());
    return descending ? out.reverse() : out;
  }

  _siftUp(idx) {
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this._cmp(this._data[idx], this._data[parent]) < 0) {
        [this._data[idx], this._data[parent]] = [this._data[parent], this._data[idx]];
        idx = parent;
      } else break;
    }
  }

  _siftDown(idx) {
    const n = this._data.length;
    while (true) {
      const left = 2 * idx + 1;
      const right = 2 * idx + 2;
      let smallest = idx;
      if (left < n && this._cmp(this._data[left], this._data[smallest]) < 0) smallest = left;
      if (right < n && this._cmp(this._data[right], this._data[smallest]) < 0) smallest = right;
      if (smallest === idx) break;
      [this._data[idx], this._data[smallest]] = [this._data[smallest], this._data[idx]];
      idx = smallest;
    }
  }
}

module.exports = { MinHeap };
