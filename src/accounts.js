import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { DatabaseSync } from 'node:sqlite';
import { supportedGrades } from './grades.js';
import { migrateDatabase } from './migrations.js';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAccounts(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  db.exec(`CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    parent_email TEXT NOT NULL,
    grade TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    approved INTEGER NOT NULL DEFAULT 0,
    registered_at INTEGER NOT NULL DEFAULT 0
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS approval_tokens (
    student_id INTEGER PRIMARY KEY REFERENCES students(id),
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students(id),
    expires_at INTEGER NOT NULL
  )`);
  migrateDatabase(db);

  function register({ email, parentEmail, grade, password }) {
    if (
      typeof email !== 'string' ||
      typeof parentEmail !== 'string' ||
      !emailPattern.test(email.trim()) ||
      !emailPattern.test(parentEmail.trim()) ||
      typeof grade !== 'string' ||
      !supportedGrades.includes(grade.trim()) ||
      typeof password !== 'string' ||
      password.length < 12 ||
      password.length > 256
    ) {
      throw new Error(
        'Provide valid email addresses, a grade, and a password of 12–256 characters.',
      );
    }
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const result = db
        .prepare(
          'INSERT INTO students (email, parent_email, grade, password_salt, password_hash, registered_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          normalizedEmail,
          parentEmail.trim().toLowerCase(),
          grade.trim(),
          salt,
          hash,
          Date.now(),
        );
      db.prepare(
        `INSERT INTO operational_events
        (student_id, event_type, grade, created_at) VALUES (?, ?, ?, ?)`,
      ).run(Number(result.lastInsertRowid), 'registration', grade.trim(), Date.now());
      return { id: Number(result.lastInsertRowid), email: normalizedEmail, approved: false };
    } catch (error) {
      if (
        error.code === 'ERR_SQLITE_ERROR' &&
        String(error.message).includes('UNIQUE constraint')
      ) {
        throw new Error('Account could not be created.');
      }
      throw error;
    }
  }

  function authenticate(email, password) {
    if (typeof email !== 'string' || typeof password !== 'string' || password.length > 256) {
      return null;
    }
    const student = db
      .prepare('SELECT * FROM students WHERE email = ? AND suspended = 0')
      .get(email.trim().toLowerCase());
    if (!student) return null;
    const candidate = scryptSync(password, student.password_salt, 64);
    if (!timingSafeEqual(candidate, Buffer.from(student.password_hash, 'hex'))) return null;
    return {
      id: student.id,
      email: student.email,
      grade: student.grade,
      approved: Boolean(student.approved),
    };
  }

  function createSession(studentId, { now = Date.now(), lifetimeMs = 28800000 } = {}) {
    if (!db.prepare('SELECT id FROM students WHERE id = ? AND suspended = 0').get(studentId)) {
      throw new Error('Account unavailable.');
    }
    const token = randomBytes(32).toString('hex');
    const hash = createHash('sha256').update(token).digest('hex');
    db.prepare('INSERT INTO sessions (token_hash, student_id, expires_at) VALUES (?, ?, ?)').run(
      hash,
      studentId,
      now + lifetimeMs,
    );
    return token;
  }

  function getSession(token, now = Date.now()) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
    const hash = createHash('sha256').update(token).digest('hex');
    const student = db
      .prepare(
        `SELECT students.id, students.email, students.grade, students.approved
         FROM sessions JOIN students ON students.id = sessions.student_id
         WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND students.suspended = 0`,
      )
      .get(hash, now);
    return student ? { ...student, approved: Boolean(student.approved) } : null;
  }

  function revokeSession(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return;
    const hash = createHash('sha256').update(token).digest('hex');
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
  }

  async function requestPasswordReset(
    email,
    sendEmail,
    { now = Date.now(), lifetimeMs = 60 * 60 * 1000 } = {},
  ) {
    if (
      typeof email !== 'string' ||
      !emailPattern.test(email.trim()) ||
      typeof sendEmail !== 'function'
    )
      return false;
    const normalizedEmail = email.trim().toLowerCase();
    const emailHash = createHash('sha256').update(normalizedEmail).digest('hex');
    const windowMs = 60 * 60 * 1000;
    db.exec('BEGIN IMMEDIATE');
    try {
      const attempt = db
        .prepare(
          'SELECT attempts, window_started_at AS windowStartedAt FROM password_recovery_attempts WHERE email_hash = ?',
        )
        .get(emailHash);
      if (attempt && now - attempt.windowStartedAt < windowMs && attempt.attempts >= 5) {
        db.exec('COMMIT');
        return false;
      }
      db.prepare(
        `INSERT INTO password_recovery_attempts (email_hash, attempts, window_started_at)
         VALUES (?, 1, ?) ON CONFLICT(email_hash) DO UPDATE SET
         attempts = CASE WHEN ? - window_started_at < ? THEN attempts + 1 ELSE 1 END,
         window_started_at = CASE WHEN ? - window_started_at < ? THEN window_started_at ELSE ? END`,
      ).run(emailHash, now, now, windowMs, now, windowMs, now);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    const student = db
      .prepare(
        'SELECT id, parent_email AS parentEmail FROM students WHERE email = ? AND approved = 1 AND suspended = 0',
      )
      .get(normalizedEmail);
    if (!student) return false;
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    db.prepare(
      `INSERT INTO password_reset_tokens (student_id, token_hash, expires_at) VALUES (?, ?, ?)
       ON CONFLICT(student_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at`,
    ).run(student.id, tokenHash, now + lifetimeMs);
    try {
      await sendEmail({ to: student.parentEmail, token });
      return true;
    } catch (error) {
      db.prepare('DELETE FROM password_reset_tokens WHERE student_id = ? AND token_hash = ?').run(
        student.id,
        tokenHash,
      );
      throw error;
    }
  }

  function completePasswordReset(token, password, now = Date.now()) {
    if (
      typeof token !== 'string' ||
      !/^[a-f0-9]{64}$/.test(token) ||
      typeof password !== 'string' ||
      password.length < 12 ||
      password.length > 256
    ) {
      return null;
    }
    const tokenHash = createHash('sha256').update(token).digest('hex');
    db.exec('BEGIN IMMEDIATE');
    try {
      const student = db
        .prepare(
          `SELECT s.id, s.email, s.parent_email AS parentEmail FROM password_reset_tokens t
           JOIN students s ON s.id = t.student_id
           WHERE t.token_hash = ? AND t.expires_at > ? AND s.approved = 1 AND s.suspended = 0`,
        )
        .get(tokenHash, now);
      if (!student) {
        db.exec('ROLLBACK');
        return null;
      }
      const salt = randomBytes(16).toString('hex');
      const hash = scryptSync(password, salt, 64).toString('hex');
      db.prepare('UPDATE students SET password_salt = ?, password_hash = ? WHERE id = ?').run(
        salt,
        hash,
        student.id,
      );
      db.prepare('DELETE FROM password_reset_tokens WHERE student_id = ?').run(student.id);
      db.prepare('DELETE FROM sessions WHERE student_id = ?').run(student.id);
      db.exec('COMMIT');
      return student;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  async function sendApproval(
    studentId,
    sendEmail,
    { now = Date.now(), lifetimeMs = 86400000 } = {},
  ) {
    const student = db
      .prepare('SELECT parent_email, approved FROM students WHERE id = ?')
      .get(studentId);
    if (!student || student.approved) throw new Error('Approval is unavailable.');
    const token = randomBytes(32).toString('hex');
    const hash = createHash('sha256').update(token).digest('hex');
    db.prepare(
      `INSERT INTO approval_tokens (student_id, token_hash, expires_at) VALUES (?, ?, ?)
       ON CONFLICT(student_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at`,
    ).run(studentId, hash, now + lifetimeMs);
    try {
      await sendEmail({ to: student.parent_email, token });
    } catch (error) {
      db.prepare('DELETE FROM approval_tokens WHERE student_id = ? AND token_hash = ?').run(
        studentId,
        hash,
      );
      throw error;
    }
  }

  function approve(token, now = Date.now()) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return false;
    const hash = createHash('sha256').update(token).digest('hex');
    const approval = db
      .prepare('SELECT student_id FROM approval_tokens WHERE token_hash = ? AND expires_at > ?')
      .get(hash, now);
    const result = db
      .prepare(
        `UPDATE students SET approved = 1 WHERE approved = 0 AND id =
         (SELECT student_id FROM approval_tokens WHERE token_hash = ? AND expires_at > ?)`,
      )
      .run(hash, now);
    if (result.changes === 1) {
      db.prepare('DELETE FROM approval_tokens WHERE token_hash = ?').run(hash);
      const student = db
        .prepare('SELECT id, grade FROM students WHERE id = ?')
        .get(approval.student_id);
      db.prepare(
        `INSERT INTO operational_events
        (student_id, event_type, grade, created_at) VALUES (?, ?, ?, ?)`,
      ).run(student.id, 'approval.completed', student.grade, now);
      return true;
    }
    return false;
  }

  function parentEmailForStudent(studentId) {
    const student = db
      .prepare('SELECT parent_email, approved FROM students WHERE id = ?')
      .get(studentId);
    return student?.approved ? student.parent_email : null;
  }

  function hasApprovedParentEmail(email) {
    if (typeof email !== 'string' || !emailPattern.test(email.trim())) return false;
    return Boolean(
      db
        .prepare('SELECT 1 FROM students WHERE lower(parent_email) = ? AND approved = 1 LIMIT 1')
        .get(email.trim().toLowerCase()),
    );
  }

  function listApprovedStudentsForParent(email) {
    if (typeof email !== 'string' || !emailPattern.test(email.trim())) return [];
    return db
      .prepare(
        `SELECT id, email, grade FROM students
         WHERE lower(parent_email) = ? AND approved = 1 ORDER BY registered_at, id`,
      )
      .all(email.trim().toLowerCase())
      .map((student) => ({ ...student }));
  }

  function getApprovedStudentForParent(email, studentId) {
    if (
      typeof email !== 'string' ||
      !emailPattern.test(email.trim()) ||
      !Number.isSafeInteger(studentId) ||
      studentId < 1
    ) {
      return null;
    }
    const student = db
      .prepare(
        `SELECT id, email, grade FROM students
         WHERE id = ? AND lower(parent_email) = ? AND approved = 1`,
      )
      .get(studentId, email.trim().toLowerCase());
    return student ? { ...student } : null;
  }

  function isAvailable(studentId) {
    return Boolean(
      db.prepare('SELECT id FROM students WHERE id = ? AND suspended = 0').get(studentId),
    );
  }

  return {
    register,
    authenticate,
    createSession,
    getSession,
    revokeSession,
    requestPasswordReset,
    completePasswordReset,
    sendApproval,
    approve,
    parentEmailForStudent,
    hasApprovedParentEmail,
    listApprovedStudentsForParent,
    getApprovedStudentForParent,
    isAvailable,
    close: () => db.close(),
  };
}
