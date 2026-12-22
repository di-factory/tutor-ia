import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function createParentAccess({
  filename = ':memory:',
  isApprovedParentEmail,
  signInLifetimeMs = 15 * 60 * 1000,
  sessionLifetimeMs = 8 * 60 * 60 * 1000,
} = {}) {
  if (typeof isApprovedParentEmail !== 'function') {
    throw new Error('A parent association lookup is required.');
  }
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(`CREATE TABLE IF NOT EXISTS parent_access_tokens (
    parent_email TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS parent_sessions (
    token_hash TEXT PRIMARY KEY,
    parent_email TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS parent_access_attempts (
    email_hash TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL,
    window_started_at INTEGER NOT NULL
  )`);

  async function requestSignIn(email, sendEmail, now = Date.now()) {
    if (typeof email !== 'string' || !emailPattern.test(email.trim())) return false;
    const normalizedEmail = email.trim().toLowerCase();
    const emailHash = hash(normalizedEmail);
    const windowMs = 60 * 60 * 1000;
    db.exec('BEGIN IMMEDIATE');
    try {
      const attempt = db
        .prepare(
          'SELECT attempts, window_started_at AS windowStartedAt FROM parent_access_attempts WHERE email_hash = ?',
        )
        .get(emailHash);
      if (attempt && now - attempt.windowStartedAt < windowMs && attempt.attempts >= 5) {
        db.exec('COMMIT');
        return false;
      }
      db.prepare(
        `INSERT INTO parent_access_attempts (email_hash, attempts, window_started_at)
         VALUES (?, 1, ?) ON CONFLICT(email_hash) DO UPDATE SET
         attempts = CASE WHEN ? - window_started_at < ? THEN attempts + 1 ELSE 1 END,
         window_started_at = CASE WHEN ? - window_started_at < ? THEN window_started_at ELSE ? END`,
      ).run(emailHash, now, now, windowMs, now, windowMs, now);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    if (!isApprovedParentEmail(normalizedEmail) || typeof sendEmail !== 'function') return false;

    const token = randomBytes(32).toString('hex');
    const tokenHash = hash(token);
    db.prepare(
      `INSERT INTO parent_access_tokens (parent_email, token_hash, expires_at) VALUES (?, ?, ?)
       ON CONFLICT(parent_email) DO UPDATE SET token_hash = excluded.token_hash,
       expires_at = excluded.expires_at`,
    ).run(normalizedEmail, tokenHash, now + signInLifetimeMs);
    try {
      await sendEmail({ to: normalizedEmail, token });
      return true;
    } catch (error) {
      db.prepare('DELETE FROM parent_access_tokens WHERE parent_email = ? AND token_hash = ?').run(
        normalizedEmail,
        tokenHash,
      );
      throw error;
    }
  }

  function consumeSignInToken(token, now = Date.now()) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
    const tokenHash = hash(token);
    db.exec('BEGIN IMMEDIATE');
    try {
      const row = db
        .prepare(
          'SELECT parent_email AS email FROM parent_access_tokens WHERE token_hash = ? AND expires_at > ?',
        )
        .get(tokenHash, now);
      if (!row || !isApprovedParentEmail(row.email)) {
        db.exec('ROLLBACK');
        return null;
      }
      db.prepare('DELETE FROM parent_access_tokens WHERE token_hash = ?').run(tokenHash);
      const sessionToken = randomBytes(32).toString('hex');
      db.prepare(
        'INSERT INTO parent_sessions (token_hash, parent_email, expires_at) VALUES (?, ?, ?)',
      ).run(hash(sessionToken), row.email, now + sessionLifetimeMs);
      db.exec('COMMIT');
      return { email: row.email, sessionToken };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function getSession(token, now = Date.now()) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
    const session = db
      .prepare(
        'SELECT parent_email AS email FROM parent_sessions WHERE token_hash = ? AND expires_at > ?',
      )
      .get(hash(token), now);
    return session && isApprovedParentEmail(session.email) ? { ...session } : null;
  }

  function revokeSession(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return;
    db.prepare('DELETE FROM parent_sessions WHERE token_hash = ?').run(hash(token));
  }

  return {
    requestSignIn,
    consumeSignInToken,
    getSession,
    revokeSession,
    close: () => db.close(),
  };
}
