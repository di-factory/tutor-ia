import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUsage } from '../src/usage.js';

const windowFor = (now) => ({
  start: Math.floor(now / 1000) * 1000,
  resetAt: Math.floor(now / 1000) * 1000 + 1000,
});

test('limits are per student and reset according to the supplied policy', () => {
  const usage = createUsage({ limit: 2, windowFor });
  try {
    const first = usage.reserve(1, 1500);
    usage.complete(first.reservation);
    const second = usage.reserve(1, 1500);
    assert.equal(second.remaining, 0);
    assert.equal(usage.reserve(1, 1500).reservation, null);
    assert.equal(usage.status(2, 1500).remaining, 2);
    assert.deepEqual(usage.status(1, 2000), { limit: 2, remaining: 2, resetAt: 3000 });
    usage.release(second.reservation);
    assert.equal(usage.status(1, 1500).remaining, 1);
    usage.release(first.reservation);
    assert.equal(usage.status(1, 1500).remaining, 1);
  } finally {
    usage.close();
  }
});

test('invalid limits and reset policies are rejected', () => {
  assert.throws(() => createUsage({ limit: 0, windowFor }));
  const usage = createUsage({ limit: 1, windowFor: () => ({ start: 3, resetAt: 2 }) });
  try {
    assert.throws(() => usage.reserve(1, 2));
  } finally {
    usage.close();
  }
});

test('effective limits are resolved dynamically for both status and reservations', () => {
  const limits = new Map([
    [1, 2],
    [2, 5],
  ]);
  const usage = createUsage({ limitFor: (studentId) => limits.get(studentId) || 10, windowFor });
  try {
    const first = usage.reserve(1, 1500);
    usage.complete(first.reservation);
    assert.deepEqual(usage.status(1, 1500), { limit: 2, remaining: 1, resetAt: 2000 });
    limits.set(1, 4);
    assert.deepEqual(usage.status(1, 1500), { limit: 4, remaining: 3, resetAt: 2000 });
    assert.equal(usage.reserve(2, 1500).limit, 5);
  } finally {
    usage.close();
  }
});
