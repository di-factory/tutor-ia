import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { DatabaseSync } from 'node:sqlite';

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
    approved INTEGER NOT NULL DEFAULT 0
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS approval_tokens (
    student_id INTEGER PRIMARY KEY REFERENCES students(id),
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
  )`);

  function register({ email, parentEmail, grade, password }) {
    if (
      typeof email !== 'string' ||
      typeof parentEmail !== 'string' ||
      !emailPattern.test(email.trim()) ||
      !emailPattern.test(parentEmail.trim()) ||
      typeof grade !== 'string' ||
      !grade.trim() ||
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
          'INSERT INTO students (email, parent_email, grade, password_salt, password_hash) VALUES (?, ?, ?, ?, ?)',
        )
        .run(normalizedEmail, parentEmail.trim().toLowerCase(), grade.trim(), salt, hash);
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
      .prepare('SELECT * FROM students WHERE email = ?')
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
    const result = db
      .prepare(
        `UPDATE students SET approved = 1 WHERE approved = 0 AND id =
         (SELECT student_id FROM approval_tokens WHERE token_hash = ? AND expires_at > ?)`,
      )
      .run(hash, now);
    if (result.changes === 1) {
      db.prepare('DELETE FROM approval_tokens WHERE token_hash = ?').run(hash);
      return true;
    }
    return false;
  }

  return { register, authenticate, sendApproval, approve, close: () => db.close() };
}
