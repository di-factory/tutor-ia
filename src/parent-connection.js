import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { DatabaseSync } from 'node:sqlite';

export function createParentConnection({ filename = ':memory:', encryptionKey }) {
  if (!/^[a-f0-9]{64}$/i.test(encryptionKey || '')) {
    throw new Error('PARENT_KEY_ENCRYPTION_KEY must be 32-byte hex.');
  }
  const key = Buffer.from(encryptionKey, 'hex');
  const db = new DatabaseSync(filename);
  db.exec(`CREATE TABLE IF NOT EXISTS parent_connections (
    student_id INTEGER PRIMARY KEY,
    iv TEXT NOT NULL,
    auth_tag TEXT NOT NULL,
    ciphertext TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS parent_connection_tokens (
    student_id INTEGER PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
  )`);

  function encryptAndStore(studentId, apiKey, now = Date.now()) {
    if (
      !Number.isSafeInteger(studentId) ||
      studentId < 1 ||
      typeof apiKey !== 'string' ||
      apiKey.length < 20 ||
      apiKey.length > 4096 ||
      /\s/.test(apiKey)
    ) {
      throw new Error('A valid parent API key is required.');
    }
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);
    db.prepare(
      `INSERT INTO parent_connections
      (student_id, iv, auth_tag, ciphertext, created_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(student_id) DO UPDATE SET iv=excluded.iv, auth_tag=excluded.auth_tag,
      ciphertext=excluded.ciphertext, created_at=excluded.created_at`,
    ).run(
      studentId,
      iv.toString('hex'),
      cipher.getAuthTag().toString('hex'),
      ciphertext.toString('hex'),
      now,
    );
  }

  async function requestConnection(studentId, parentEmail, sendEmail, now = Date.now()) {
    if (!Number.isSafeInteger(studentId) || studentId < 1 || typeof sendEmail !== 'function') {
      throw new Error('Parent connection request is invalid.');
    }
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    db.prepare(
      `INSERT INTO parent_connection_tokens (student_id, token_hash, expires_at)
      VALUES (?, ?, ?) ON CONFLICT(student_id) DO UPDATE SET token_hash=excluded.token_hash,
      expires_at=excluded.expires_at`,
    ).run(studentId, tokenHash, now + 86400000);
    try {
      await sendEmail({ to: parentEmail, token });
    } catch (error) {
      db.prepare(
        'DELETE FROM parent_connection_tokens WHERE student_id = ? AND token_hash = ?',
      ).run(studentId, tokenHash);
      throw error;
    }
  }

  function studentForToken(token, now = Date.now()) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
    const tokenHash = createHash('sha256').update(token).digest('hex');
    return (
      db
        .prepare(
          'SELECT student_id FROM parent_connection_tokens WHERE token_hash = ? AND expires_at > ?',
        )
        .get(tokenHash, now)?.student_id ?? null
    );
  }

  function setForStudent(token, apiKey, now = Date.now()) {
    const studentId = studentForToken(token, now);
    if (!studentId) return false;
    db.exec('BEGIN IMMEDIATE');
    try {
      if (studentForToken(token, now) !== studentId) {
        db.exec('ROLLBACK');
        return false;
      }
      encryptAndStore(studentId, apiKey, now);
      const tokenHash = createHash('sha256').update(token).digest('hex');
      db.prepare(
        'DELETE FROM parent_connection_tokens WHERE student_id = ? AND token_hash = ?',
      ).run(studentId, tokenHash);
      db.exec('COMMIT');
      return true;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function getForStudent(studentId) {
    const row = db
      .prepare('SELECT iv, auth_tag, ciphertext FROM parent_connections WHERE student_id = ?')
      .get(studentId);
    if (!row) return null;
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(row.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(row.auth_tag, 'hex'));
    const apiKey = Buffer.concat([
      decipher.update(Buffer.from(row.ciphertext, 'hex')),
      decipher.final(),
    ]).toString('utf8');
    return { provider: 'openai-api', apiKey };
  }

  function disconnect(studentId) {
    return (
      db.prepare('DELETE FROM parent_connections WHERE student_id = ?').run(studentId).changes > 0
    );
  }

  function disconnectWithToken(token, now = Date.now()) {
    const studentId = studentForToken(token, now);
    if (!studentId) return false;
    db.exec('BEGIN IMMEDIATE');
    try {
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const valid = db
        .prepare(
          'SELECT 1 FROM parent_connection_tokens WHERE student_id = ? AND token_hash = ? AND expires_at > ?',
        )
        .get(studentId, tokenHash, now);
      if (!valid) {
        db.exec('ROLLBACK');
        return false;
      }
      db.prepare('DELETE FROM parent_connections WHERE student_id = ?').run(studentId);
      db.prepare('DELETE FROM parent_connection_tokens WHERE student_id = ?').run(studentId);
      db.exec('COMMIT');
      return true;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {
    requestConnection,
    setForStudent,
    getForStudent,
    disconnect,
    disconnectWithToken,
    close: () => db.close(),
  };
}
