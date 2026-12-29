'use strict';
// Small in-memory activity feed for the admin panel.
// Discord is the durable log; this is the last 250 events, for the live UI.
const MAX = 250;
const entries = [];

function push(entry) {
  entries.unshift({
    id: entries.length ? entries[0].id + 1 : 1,
    at: Date.now(),
    ...entry,
  });
  if (entries.length > MAX) entries.length = MAX;
}

function list(limit = 60) {
  return entries.slice(0, Math.max(1, Math.min(Number(limit) || 60, MAX)));
}

module.exports = { push, list };
