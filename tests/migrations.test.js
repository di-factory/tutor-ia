import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { migrateDatabase } from '../src/migrations.js';

function createLegacyDatabase(filename, includeStudent = false) {
  const db = new DatabaseSync(filename);
  db.exec(`CREATE TABLE students (
    id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, parent_email TEXT NOT NULL,
    grade TEXT NOT NULL, password_salt TEXT NOT NULL, password_hash TEXT NOT NULL,
    approved INTEGER NOT NULL DEFAULT 0
  )`);
  if (includeStudent) {
    db.prepare(
      `INSERT INTO students
      (email, parent_email, grade, password_salt, password_hash, approved)
      VALUES (?, ?, ?, ?, ?, 1)`,
    ).run('student@example.test', 'parent@example.test', '6', 'salt', 'hash');
  }
  db.close();
}

test('migration preserves existing accounts, is repeatable, and creates Admin tables', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-migration-'));
  const filename = join(directory, 'accounts.sqlite');
  const backup = join(directory, 'accounts.sqlite.bak');
  const source = join(directory, 'legacy.sqlite');
  try {
    createLegacyDatabase(source, true);
    copyFileSync(source, filename);
    copyFileSync(filename, backup);

    assert.deepEqual(migrateDatabase(filename), { version: 8 });
    assert.deepEqual(migrateDatabase(filename), { version: 8 });
    const db = new DatabaseSync(filename);
    try {
      assert.equal(
        db.prepare('SELECT email FROM students WHERE id = 1').get().email,
        'student@example.test',
      );
      const columns = db
        .prepare('PRAGMA table_info(students)')
        .all()
        .map((column) => column.name);
      assert.ok(columns.includes('suspended'));
      assert.ok(columns.includes('daily_limit_override'));
      for (const table of [
        'admin_users',
        'admin_sessions',
        'admin_audit',
        'platform_settings',
        'operational_events',
        'admin_login_attempts',
        'password_reset_tokens',
        'password_recovery_attempts',
        'parent_access_tokens',
        'parent_sessions',
        'parent_access_attempts',
        'session_summaries',
        'study_plans',
        'study_plan_sessions',
        'student_email_verifications',
        'study_reminder_preferences',
        'reminder_occurrences',
      ]) {
        assert.ok(
          db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table),
        );
      }
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 8);
    } finally {
      db.close();
    }
    copyFileSync(backup, filename);
    const restored = new DatabaseSync(filename);
    try {
      assert.equal(restored.prepare('PRAGMA user_version').get().user_version, 0);
      assert.equal(
        restored.prepare('SELECT email FROM students WHERE id = 1').get().email,
        'student@example.test',
      );
    } finally {
      restored.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('failed migration rolls back schema changes and can be retried', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-migration-rollback-'));
  const filename = join(directory, 'accounts.sqlite');
  try {
    createLegacyDatabase(filename);
    const db = new DatabaseSync(filename);
    db.exec('CREATE TABLE admin_users (collision INTEGER)');
    db.close();

    assert.throws(() => migrateDatabase(filename));
    const verify = new DatabaseSync(filename);
    try {
      const columns = verify
        .prepare('PRAGMA table_info(students)')
        .all()
        .map((column) => column.name);
      assert.equal(columns.includes('suspended'), false);
      assert.equal(verify.prepare('PRAGMA user_version').get().user_version, 0);
      verify.exec('DROP TABLE admin_users');
    } finally {
      verify.close();
    }
    assert.deepEqual(migrateDatabase(filename), { version: 8 });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
