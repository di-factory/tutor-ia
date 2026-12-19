import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runDueReminders, createReminderScheduler } from '../src/reminder-scheduler.js';
import { createAccounts } from '../src/accounts.js';
import { createConversations } from '../src/conversations.js';
import { createLearningRecords } from '../src/learning-records.js';

test('scheduled reminders go to the parent and verified student once, while paused schedules are skipped', async () => {
  const occurrences = new Set();
  const schedules = [
    {
      studentId: 1,
      studentEmail: 'student@example.test',
      parentEmail: 'parent@example.test',
      days: [0],
      localTime: '17:00',
      studentEmailVerified: false,
      paused: false,
    },
    {
      studentId: 2,
      studentEmail: 'verified@example.test',
      parentEmail: 'parent2@example.test',
      days: [0],
      localTime: '17:00',
      studentEmailVerified: true,
      paused: false,
    },
    {
      studentId: 3,
      studentEmail: 'paused@example.test',
      parentEmail: 'parent3@example.test',
      days: [0],
      localTime: '17:00',
      studentEmailVerified: true,
      paused: true,
    },
  ];
  const learningRecords = {
    listReminderSchedules: () => schedules,
    claimReminderOccurrence(studentId, key) {
      const composite = `${studentId}:${key}`;
      if (occurrences.has(composite)) return false;
      occurrences.add(composite);
      return true;
    },
  };
  const emails = [];
  const args = {
    learningRecords,
    now: Date.parse('2026-12-20T23:00:00.000Z'),
    sendStudyReminderEmail: async ({ to }) => emails.push(to),
  };
  assert.deepEqual(await runDueReminders(args), { claimed: 2, deliveries: 3 });
  assert.deepEqual(
    emails.sort(),
    ['parent2@example.test', 'parent@example.test', 'verified@example.test'].sort(),
  );
  assert.deepEqual(await runDueReminders(args), { claimed: 0, deliveries: 0 });
});

test('scheduler starts one interval and stops it on shutdown', () => {
  let callback;
  let cleared;
  const scheduler = createReminderScheduler({
    learningRecords: { listReminderSchedules: () => [] },
    sendStudyReminderEmail: async () => {},
    setIntervalFn(fn, delay) {
      assert.equal(delay, 60000);
      callback = fn;
      return 42;
    },
    clearIntervalFn(handle) {
      cleared = handle;
    },
  });
  scheduler.start();
  scheduler.start();
  assert.equal(typeof callback, 'function');
  scheduler.stop();
  assert.equal(cleared, 42);
});

test('claimed reminder occurrences survive closing and reopening the SQLite store', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-reminder-store-'));
  const filename = join(directory, 'records.sqlite');
  const accounts = createAccounts();
  const conversations = createConversations();
  try {
    const first = createLearningRecords({ filename, accounts, conversations });
    assert.equal(first.claimReminderOccurrence(8, '2026-12-20T17:00', 1), true);
    first.close();
    const reopened = createLearningRecords({ filename, accounts, conversations });
    assert.equal(reopened.claimReminderOccurrence(8, '2026-12-20T17:00', 2), false);
    reopened.close();
  } finally {
    conversations.close();
    accounts.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
