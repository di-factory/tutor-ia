import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// The caller supplies the daily reset policy; no release timezone is assumed here.
export function createUsage({ filename = ':memory:', limit, limitFor, windowFor }) {
  if (
    ((!Number.isSafeInteger(limit) || limit < 1) && typeof limitFor !== 'function') ||
    typeof windowFor !== 'function'
  ) {
    throw new Error('A positive daily limit and reset policy are required.');
  }
  const db = new DatabaseSync(filename);
  db.exec(`CREATE TABLE IF NOT EXISTS usage_reservations (
    id TEXT PRIMARY KEY,
    student_id INTEGER NOT NULL,
    window_start INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending', 'complete'))
  );
  CREATE INDEX IF NOT EXISTS usage_by_student_window ON usage_reservations(student_id, window_start);`);

  function getWindow(now) {
    const window = windowFor(now);
    if (
      !Number.isSafeInteger(window?.start) ||
      !Number.isSafeInteger(window?.resetAt) ||
      window.start > now ||
      window.resetAt <= now ||
      window.resetAt <= window.start
    ) {
      throw new Error('Invalid usage window.');
    }
    return window;
  }

  function getLimit(studentId) {
    const current = typeof limitFor === 'function' ? limitFor(studentId) : limit;
    if (!Number.isSafeInteger(current) || current < 1) throw new Error('Invalid daily limit.');
    return current;
  }

  function status(studentId, now = Date.now()) {
    const window = getWindow(now);
    const currentLimit = getLimit(studentId);
    const row = db
      .prepare(
        'SELECT COUNT(*) AS used FROM usage_reservations WHERE student_id = ? AND window_start = ?',
      )
      .get(studentId, window.start);
    return {
      limit: currentLimit,
      remaining: Math.max(0, currentLimit - row.used),
      resetAt: window.resetAt,
    };
  }

  function reserve(studentId, now = Date.now()) {
    if (!Number.isSafeInteger(studentId) || studentId < 1) throw new Error('Invalid student.');
    const window = getWindow(now);
    db.exec('BEGIN IMMEDIATE');
    try {
      const current = status(studentId, now);
      if (current.remaining === 0) {
        db.exec('COMMIT');
        return { reservation: null, ...current };
      }
      const reservation = randomUUID();
      db.prepare(
        'INSERT INTO usage_reservations (id, student_id, window_start, status) VALUES (?, ?, ?, ?)',
      ).run(reservation, studentId, window.start, 'pending');
      db.exec('COMMIT');
      return {
        reservation,
        limit: current.limit,
        remaining: current.remaining - 1,
        resetAt: window.resetAt,
      };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function complete(reservation) {
    db.prepare(
      "UPDATE usage_reservations SET status = 'complete' WHERE id = ? AND status = 'pending'",
    ).run(reservation);
  }

  function release(reservation) {
    db.prepare("DELETE FROM usage_reservations WHERE id = ? AND status = 'pending'").run(
      reservation,
    );
  }

  return { status, reserve, complete, release, close: () => db.close() };
}
