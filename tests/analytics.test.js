import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createAccounts } from '../src/accounts.js';
import { createAdminStore } from '../src/admin-store.js';

test('operational analytics report counts and breakdowns from metadata only', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-analytics-'));
  const filename = join(directory, 'accounts.sqlite');
  const accounts = createAccounts(filename);
  const adminStore = createAdminStore(filename);
  try {
    const student = accounts.register({
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '8',
      password: 'a-strong-student-passphrase',
    });
    let token;
    await accounts.sendApproval(student.id, async ({ token: value }) => {
      token = value;
    });
    assert.equal(accounts.approve(token), true);
    const db = new DatabaseSync(filename);
    const startedAt = Number(
      db.prepare("SELECT value FROM platform_settings WHERE key = 'analytics_started_at'").get()
        .value,
    );
    db.close();
    const from = startedAt;
    const to = startedAt + 86400000;
    adminStore.recordOperationalEvent({
      studentId: student.id,
      eventType: 'answer.success',
      grade: '8',
      subject: 'maths',
      topic: 'Fractions',
      now: from + 1000,
    });
    adminStore.recordOperationalEvent({
      studentId: student.id,
      eventType: 'quota.used',
      grade: '8',
      subject: 'maths',
      topic: 'Fractions',
      now: from + 1000,
    });
    adminStore.recordOperationalEvent({
      studentId: student.id,
      eventType: 'provider.failure',
      grade: '8',
      subject: 'maths',
      topic: 'Fractions',
      now: from + 2000,
    });

    const analytics = adminStore.getAnalytics({ from, to });
    assert.equal(analytics.completeness.complete, true);
    assert.equal(analytics.accounts.approved, 1);
    assert.equal(analytics.metrics.registrations, 1);
    assert.equal(analytics.metrics.approvals, 1);
    assert.equal(analytics.metrics.activeStudents, 1);
    assert.equal(analytics.metrics.successfulAnswers, 1);
    assert.equal(analytics.metrics.quotaUsed, 1);
    assert.equal(analytics.metrics.providerFailures, 1);
    assert.deepEqual(analytics.breakdowns.topic, [{ value: 'Fractions', count: 1 }]);
    assert.equal(analytics.daily[0].successfulAnswers, 1);
    adminStore.setStudentSuspended(student.id, true);
    assert.equal(adminStore.getAnalytics({ from, to }).metrics.activeStudents, 0);

    const contents = new DatabaseSync(filename);
    try {
      const schema = contents
        .prepare('PRAGMA table_info(operational_events)')
        .all()
        .map((column) => column.name);
      assert.equal(schema.includes('question'), false);
      assert.equal(schema.includes('answer'), false);
      assert.equal(JSON.stringify(analytics).includes('a student message'), false);
    } finally {
      contents.close();
    }
  } finally {
    adminStore.close();
    accounts.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
