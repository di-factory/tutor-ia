import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mexicoCityDailyWindow } from '../src/daily-window.js';

test('daily usage resets at Mexico City midnight and keeps local days distinct', () => {
  const beforeMidnight = Date.UTC(2026, 11, 17, 5, 59, 59);
  const afterMidnight = Date.UTC(2026, 11, 17, 6);
  const priorWindow = mexicoCityDailyWindow(beforeMidnight);
  const nextWindow = mexicoCityDailyWindow(afterMidnight);

  assert.equal(priorWindow.resetAt, afterMidnight);
  assert.equal(nextWindow.start, afterMidnight);
  assert.equal(nextWindow.resetAt - nextWindow.start, 86400000);
});

test('daily usage windows account for the Mexico City UTC offset', () => {
  const window = mexicoCityDailyWindow(Date.UTC(2026, 5, 1, 18));
  assert.equal(new Date(window.start).toISOString(), '2026-06-01T06:00:00.000Z');
  assert.equal(new Date(window.resetAt).toISOString(), '2026-06-02T06:00:00.000Z');
});
