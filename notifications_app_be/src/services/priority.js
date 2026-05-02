/**
 * Priority scoring for the notifications priority inbox.
 *
 * Per spec: priority = combination of TYPE weight (Placement > Result > Event)
 * and RECENCY (more recent = higher priority).
 *
 * Scoring formula
 * ---------------
 *   priority = typeWeight + recencyScore
 *
 * where
 *
 *   typeWeight       Placement = 100, Result = 50, Event = 20
 *   recencyScore     a value in [0, 50] computed from age in hours, decaying
 *                    exponentially so that "very recent" still meaningfully
 *                    beats "a few hours old" but "1 day" vs "2 days" matters
 *                    less.
 *
 * Why these magnitudes?
 *   - The type weights are spaced widely enough that a Placement notification
 *     from 2 days ago still beats an Event from 5 minutes ago - the spec
 *     phrasing "Placement > Result > Event" implies type dominates recency
 *     when the two conflict, which is how a real campus inbox should behave
 *     (job offers shouldn't be buried under farewell-party invites).
 *   - The recency component still differentiates within a type, so two
 *     placement notifications get ordered by when they arrived.
 */
'use strict';

const TYPE_WEIGHTS = {
  Placement: 100,
  Result: 50,
  Event: 20,
};

const DEFAULT_TYPE_WEIGHT = 10; // unknown type fallback
const RECENCY_MAX = 50;
const RECENCY_HALF_LIFE_HOURS = 24; // half-life: 1 day

/**
 * Convert a notification timestamp string ("YYYY-MM-DD HH:MM:SS") into a
 * recency score in [0, RECENCY_MAX]. `now` is injectable for testability.
 */
function recencyScore(timestampStr, now = Date.now()) {
  // The upstream timestamps are space-separated; convert to ISO so Date()
  // parses reliably across runtimes.
  const iso = timestampStr.replace(' ', 'T') + 'Z';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 0;

  const ageMs = Math.max(0, now - ts);
  const ageHours = ageMs / (1000 * 60 * 60);

  // Exponential decay: score = MAX * 0.5^(age / halfLife)
  const decay = Math.pow(0.5, ageHours / RECENCY_HALF_LIFE_HOURS);
  return RECENCY_MAX * decay;
}

function typeWeight(type) {
  return Object.prototype.hasOwnProperty.call(TYPE_WEIGHTS, type)
    ? TYPE_WEIGHTS[type]
    : DEFAULT_TYPE_WEIGHT;
}

/**
 * @param {{Type: string, Timestamp: string}} notification
 * @param {number} [now]
 * @returns {number}
 */
function priorityOf(notification, now = Date.now()) {
  return typeWeight(notification.Type) + recencyScore(notification.Timestamp, now);
}

module.exports = {
  priorityOf,
  recencyScore,
  typeWeight,
  TYPE_WEIGHTS,
};
