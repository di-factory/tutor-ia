import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { Buffer } from 'node:buffer';
import { DatabaseSync } from 'node:sqlite';
import { verifyTotp } from './totp.js';
import { defaultSummaryTemplate, isValidSummaryTemplate } from './summary-template.js';

const MIN_LIMIT = 1;
const MAX_LIMIT = 1000;
const IDLE_MS = 30 * 60 * 1000;
const ABSOLUTE_MS = 8 * 60 * 60 * 1000;

function validateLimit(value) {
  if (!Number.isSafeInteger(value) || value < MIN_LIMIT || value > MAX_LIMIT) {
    throw new Error(`Daily question limit must be an integer from ${MIN_LIMIT} to ${MAX_LIMIT}.`);
  }
  return value;
}

export function createAdminStore(
  filename,
  { defaultLimit = 10, encryptionKey, allowPasswordOnlyDevelopment = false } = {},
) {
  validateLimit(defaultLimit);
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(`CREATE TABLE IF NOT EXISTS platform_settings (
    key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL, totp_secret TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES admin_users(id),
    created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_audit (
    id INTEGER PRIMARY KEY, admin_id INTEGER, action TEXT NOT NULL, target TEXT,
    outcome TEXT NOT NULL, summary TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_login_attempts (
    identifier_hash TEXT PRIMARY KEY, failures INTEGER NOT NULL, window_started_at INTEGER NOT NULL
  );`);
  db.prepare(
    'INSERT OR IGNORE INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)',
  ).run('daily_question_limit', String(defaultLimit), Date.now());
  db.prepare(
    'INSERT OR IGNORE INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)',
  ).run('analytics_started_at', String(Date.now()), Date.now());
  const ownerExists = db.prepare('SELECT 1 FROM admin_users LIMIT 1').get();
  if (ownerExists && !/^[a-f0-9]{64}$/i.test(encryptionKey || '')) {
    db.close();
    throw new Error('Set ADMIN_MFA_ENCRYPTION_KEY to 32 bytes of hex.');
  }

  function keyBytes() {
    if (!/^[a-f0-9]{64}$/i.test(encryptionKey || '')) {
      throw new Error('Set ADMIN_MFA_ENCRYPTION_KEY to 32 bytes of hex.');
    }
    return Buffer.from(encryptionKey, 'hex');
  }

  function encryptSecret(value) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', keyBytes(), iv);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
  }

  function decryptSecret(value) {
    const payload = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', keyBytes(), payload.subarray(0, 12));
    decipher.setAuthTag(payload.subarray(12, 28));
    return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString(
      'utf8',
    );
  }

  function getDefaultLimit() {
    const setting = db
      .prepare('SELECT value FROM platform_settings WHERE key = ?')
      .get('daily_question_limit');
    return validateLimit(Number(setting?.value));
  }

  function getSummaryTemplate() {
    const setting = db
      .prepare('SELECT value FROM platform_settings WHERE key = ?')
      .get('summary_template');
    return setting?.value || defaultSummaryTemplate;
  }

  function setSummaryTemplate(markdown, { adminId = null, now = Date.now() } = {}) {
    if (!isValidSummaryTemplate(markdown)) {
      throw new Error(
        'Summary template must be Markdown under 12,000 characters and include all required sections.',
      );
    }
    db.prepare(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    ).run('summary_template', markdown, now);
    if (adminId !== null) {
      recordAudit({
        adminId,
        action: 'settings.summary-template.update',
        outcome: 'success',
        summary: 'Session summary format updated',
        now,
      });
    }
    return markdown;
  }

  function setDefaultLimit(value, options = Date.now()) {
    validateLimit(value);
    const now = typeof options === 'number' ? options : options.now || Date.now();
    const adminId = typeof options === 'object' ? (options.adminId ?? null) : null;
    const before = getDefaultLimit();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE platform_settings SET value = ?, updated_at = ? WHERE key = ?').run(
        String(value),
        now,
        'daily_question_limit',
      );
      if (adminId !== null) {
        recordAudit({
          adminId,
          action: 'settings.daily-limit.update',
          outcome: 'success',
          summary: `Default daily limit changed from ${before} to ${value}`,
          now,
        });
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return value;
  }

  function listStudents({ search = '', limit = 50 } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const query = String(search).trim().toLowerCase().slice(0, 120);
    const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    return db
      .prepare(
        `SELECT s.id, s.email, s.grade, s.approved, s.suspended, s.registered_at AS registeredAt,
          s.daily_limit_override AS dailyLimitOverride,
          (SELECT MAX(e.created_at) FROM operational_events e
            WHERE e.student_id = s.id AND e.event_type = 'answer.success') AS lastActiveAt
        FROM students s WHERE (? = '' OR lower(s.email) LIKE ? ESCAPE '\\')
        ORDER BY s.registered_at DESC, s.id DESC LIMIT ?`,
      )
      .all(query, pattern, safeLimit)
      .map((student) => ({
        ...student,
        approved: Boolean(student.approved),
        suspended: Boolean(student.suspended),
        effectiveDailyLimit: student.dailyLimitOverride ?? getDefaultLimit(),
      }));
  }

  function getStudent(studentId) {
    const student = db
      .prepare(
        `SELECT s.id, s.email, s.grade, s.approved, s.suspended,
          s.registered_at AS registeredAt,
          s.daily_limit_override AS dailyLimitOverride,
          (SELECT MAX(e.created_at) FROM operational_events e
            WHERE e.student_id = s.id AND e.event_type = 'answer.success') AS lastActiveAt
        FROM students s WHERE s.id = ?`,
      )
      .get(studentId);
    return student
      ? {
          ...student,
          approved: Boolean(student.approved),
          suspended: Boolean(student.suspended),
          effectiveDailyLimit: student.dailyLimitOverride ?? getDefaultLimit(),
        }
      : null;
  }

  function setStudentSuspended(studentId, suspended, { adminId = null, now = Date.now() } = {}) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const before = getStudent(studentId);
      if (!before) {
        db.exec('ROLLBACK');
        return null;
      }
      db.prepare('UPDATE students SET suspended = ? WHERE id = ?').run(
        suspended ? 1 : 0,
        studentId,
      );
      if (suspended) db.prepare('DELETE FROM sessions WHERE student_id = ?').run(studentId);
      if (adminId !== null) {
        recordAudit({
          adminId,
          action: suspended ? 'student.suspend' : 'student.reactivate',
          target: String(studentId),
          outcome: 'success',
          summary: `Student suspended changed from ${before.suspended} to ${Boolean(suspended)}`,
          now,
        });
      }
      db.exec('COMMIT');
      return { before: before.suspended, after: Boolean(suspended) };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function setStudentLimitOverride(studentId, limit, { adminId = null, now = Date.now() } = {}) {
    if (limit !== null) validateLimit(limit);
    db.exec('BEGIN IMMEDIATE');
    try {
      const before = getStudent(studentId);
      if (!before) {
        db.exec('ROLLBACK');
        return null;
      }
      db.prepare('UPDATE students SET daily_limit_override = ? WHERE id = ?').run(limit, studentId);
      if (adminId !== null) {
        recordAudit({
          adminId,
          action: 'student.quota.update',
          target: String(studentId),
          outcome: 'success',
          summary: `Daily limit override changed from ${before.dailyLimitOverride ?? 'default'} to ${limit ?? 'default'}`,
          now,
        });
      }
      db.exec('COMMIT');
      return { before: before.dailyLimitOverride, after: limit };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function getEffectiveLimit(studentId) {
    const hasStudentsTable = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'students'")
      .get();
    if (!hasStudentsTable) return getDefaultLimit();
    const row = db.prepare('SELECT daily_limit_override FROM students WHERE id = ?').get(studentId);
    return row?.daily_limit_override ?? getDefaultLimit();
  }

  function recordOperationalEvent({
    studentId,
    eventType,
    grade = null,
    subject = null,
    topic = null,
    now = Date.now(),
  }) {
    if (!Number.isSafeInteger(studentId) || studentId < 1) return;
    const allowed = new Set([
      'registration',
      'approval.completed',
      'answer.success',
      'provider.failure',
      'quota.used',
      'quota.exhausted',
    ]);
    if (!allowed.has(eventType)) throw new Error('Unsupported operational event.');
    db.prepare(
      `INSERT INTO operational_events
      (student_id, event_type, grade, subject, topic, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(studentId, eventType, grade, subject, topic, now);
  }

  function getAnalytics({ from, to }) {
    if (
      !Number.isSafeInteger(from) ||
      !Number.isSafeInteger(to) ||
      to <= from ||
      to - from > 365 * 86400000
    ) {
      throw new Error('Invalid analytics range.');
    }
    const countEvent = (eventType) =>
      db
        .prepare(
          `SELECT COUNT(*) AS count FROM operational_events
      WHERE event_type = ? AND created_at >= ? AND created_at < ?`,
        )
        .get(eventType, from, to).count;
    const approved = db
      .prepare('SELECT COUNT(*) AS count FROM students WHERE approved = 1 AND suspended = 0')
      .get().count;
    const pending = db
      .prepare('SELECT COUNT(*) AS count FROM students WHERE approved = 0 AND suspended = 0')
      .get().count;
    const suspended = db
      .prepare('SELECT COUNT(*) AS count FROM students WHERE suspended = 1')
      .get().count;
    const activeStudents = db
      .prepare(
        `SELECT COUNT(DISTINCT e.student_id) AS count FROM operational_events e
        JOIN students s ON s.id = e.student_id
        WHERE e.event_type = 'answer.success' AND e.created_at >= ? AND e.created_at < ?
          AND s.approved = 1 AND s.suspended = 0`,
      )
      .get(from, to).count;
    const byField = (field) =>
      db
        .prepare(
          `SELECT ${field} AS value, COUNT(*) AS count
      FROM operational_events WHERE event_type = 'answer.success' AND created_at >= ? AND created_at < ?
        AND ${field} IS NOT NULL AND ${field} != ''
      GROUP BY ${field} ORDER BY count DESC, value ASC LIMIT 100`,
        )
        .all(from, to)
        .map((row) => ({ value: row.value, count: row.count }));
    const daily = db
      .prepare(
        `SELECT date(created_at / 1000, 'unixepoch') AS day,
        SUM(event_type = 'registration') AS registrations,
        SUM(event_type = 'approval.completed') AS approvals,
        SUM(event_type = 'answer.success') AS successfulAnswers,
        SUM(event_type = 'quota.used') AS quotaUsed,
        SUM(event_type = 'quota.exhausted') AS quotaExhausted,
        SUM(event_type = 'provider.failure') AS providerFailures
      FROM operational_events WHERE created_at >= ? AND created_at < ?
      GROUP BY day ORDER BY day LIMIT 1000`,
      )
      .all(from, to)
      .map((row) => ({ ...row }));
    const metricsStartedAt = Number(
      db.prepare('SELECT value FROM platform_settings WHERE key = ?').get('analytics_started_at')
        ?.value || 0,
    );
    return {
      range: { from, to },
      completeness: { complete: from >= metricsStartedAt, metricsStartedAt },
      accounts: { approved, pending, suspended },
      metrics: {
        registrations: countEvent('registration'),
        approvals: countEvent('approval.completed'),
        activeStudents,
        successfulAnswers: countEvent('answer.success'),
        quotaUsed: countEvent('quota.used'),
        quotaExhausted: countEvent('quota.exhausted'),
        providerFailures: countEvent('provider.failure'),
      },
      breakdowns: { grade: byField('grade'), subject: byField('subject'), topic: byField('topic') },
      daily,
    };
  }

  function provisionOwner({ email, password, totpSecret, setupToken, now = Date.now() }) {
    const normalizedEmail = String(email || '')
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))
      throw new Error('Valid owner email required.');
    if (typeof password !== 'string' || password.length < 14 || password.length > 256) {
      throw new Error('Owner password must contain 14 to 256 characters.');
    }
    if (typeof totpSecret !== 'string' || !/^[A-Z2-7]{32}$/.test(totpSecret)) {
      throw new Error('A valid TOTP secret is required.');
    }
    if (typeof setupToken !== 'string' || setupToken.length < 32) {
      throw new Error('A temporary setup token of at least 32 characters is required.');
    }
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    db.exec('BEGIN IMMEDIATE');
    try {
      if (db.prepare('SELECT 1 FROM admin_users LIMIT 1').get())
        throw new Error('An owner is already provisioned.');
      const result = db
        .prepare(
          `INSERT INTO admin_users
      (email, password_salt, password_hash, totp_secret, active, created_at)
      VALUES (?, ?, ?, ?, 1, ?)`,
        )
        .run(normalizedEmail, salt, hash, encryptSecret(totpSecret), now);
      db.prepare('INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)').run(
        'owner_recovery_token_hash',
        createHash('sha256').update(setupToken).digest('hex'),
        now,
      );
      recordAudit({
        adminId: Number(result.lastInsertRowid),
        action: 'owner.provision',
        target: normalizedEmail,
        outcome: 'success',
        summary: 'Owner provisioned through local setup',
        now,
      });
      db.exec('COMMIT');
      return { id: Number(result.lastInsertRowid), email: normalizedEmail };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function recordAudit({
    adminId = null,
    action,
    target = null,
    outcome,
    summary,
    now = Date.now(),
  }) {
    db.prepare(
      `INSERT INTO admin_audit (admin_id, action, target, outcome, summary, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(adminId, action, target, outcome, String(summary).slice(0, 500), now);
  }

  function resetOwnerMfa(email, totpSecret, recoveryToken, now = Date.now()) {
    const normalizedEmail = String(email || '')
      .trim()
      .toLowerCase();
    if (typeof totpSecret !== 'string' || !/^[A-Z2-7]{32}$/.test(totpSecret))
      throw new Error('A valid TOTP secret is required.');
    const savedTokenHash = db
      .prepare('SELECT value FROM platform_settings WHERE key = ?')
      .get('owner_recovery_token_hash')?.value;
    const providedTokenHash =
      typeof recoveryToken === 'string'
        ? createHash('sha256').update(recoveryToken).digest('hex')
        : '';
    if (
      !savedTokenHash ||
      !/^[a-f0-9]{64}$/.test(providedTokenHash) ||
      !timingSafeEqual(Buffer.from(savedTokenHash), Buffer.from(providedTokenHash))
    ) {
      throw new Error('Valid out-of-band recovery token required.');
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = db
        .prepare('UPDATE admin_users SET totp_secret = ? WHERE email = ? AND active = 1')
        .run(encryptSecret(totpSecret), normalizedEmail);
      if (result.changes !== 1) throw new Error('Owner account was not found.');
      db.prepare(
        'DELETE FROM admin_sessions WHERE admin_id = (SELECT id FROM admin_users WHERE email = ?)',
      ).run(normalizedEmail);
      const admin = db.prepare('SELECT id FROM admin_users WHERE email = ?').get(normalizedEmail);
      recordAudit({
        adminId: admin.id,
        action: 'owner.mfa.reset',
        target: normalizedEmail,
        outcome: 'success',
        summary: 'MFA reset through local recovery procedure',
        now,
      });
      db.prepare('UPDATE platform_settings SET value = ?, updated_at = ? WHERE key = ?').run(
        createHash('sha256').update(recoveryToken).digest('hex'),
        now,
        'owner_recovery_token_hash',
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function resetOwnerMfaForDevelopment(email, totpSecret, now = Date.now()) {
    if (process.env.NODE_ENV !== 'development' || process.env.ADMIN_ONLY_MODE !== 'true') {
      throw new Error('Development MFA reset is available only in Admin-only development mode.');
    }
    let normalizedEmail = String(email || '')
      .trim()
      .toLowerCase();
    if (typeof totpSecret !== 'string' || !/^[A-Z2-7]{32}$/.test(totpSecret)) {
      throw new Error('A valid TOTP secret is required.');
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!normalizedEmail) {
        const owners = db.prepare('SELECT email FROM admin_users WHERE active = 1').all();
        if (owners.length !== 1) {
          throw new Error(
            owners.length === 0
              ? 'No active Admin owner was found.'
              : 'Multiple active Admin owners were found; provide the owner email.',
          );
        }
        normalizedEmail = owners[0].email;
      }
      const result = db
        .prepare('UPDATE admin_users SET totp_secret = ? WHERE email = ? AND active = 1')
        .run(encryptSecret(totpSecret), normalizedEmail);
      if (result.changes !== 1) throw new Error('Owner account was not found.');
      db.prepare(
        'DELETE FROM admin_sessions WHERE admin_id = (SELECT id FROM admin_users WHERE email = ?)',
      ).run(normalizedEmail);
      const admin = db.prepare('SELECT id FROM admin_users WHERE email = ?').get(normalizedEmail);
      recordAudit({
        adminId: admin.id,
        action: 'owner.mfa.dev-reset',
        target: normalizedEmail,
        outcome: 'success',
        summary: 'MFA reset through Admin-only development CLI',
        now,
      });
      db.exec('COMMIT');
      return normalizedEmail;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function authenticate(email, password, code, now = Date.now()) {
    if (typeof email !== 'string' || typeof password !== 'string' || password.length > 256)
      return null;
    const normalizedEmail = email.trim().toLowerCase();
    const admin = db
      .prepare('SELECT * FROM admin_users WHERE email = ? AND active = 1')
      .get(normalizedEmail);
    if (!admin) {
      scryptSync(password, 'tutor-admin-dummy-salt', 64);
      return null;
    }
    const candidate = scryptSync(password, admin.password_salt, 64);
    if (!timingSafeEqual(candidate, Buffer.from(admin.password_hash, 'hex'))) return null;
    if (!allowPasswordOnlyDevelopment) {
      try {
        if (!verifyTotp(decryptSecret(admin.totp_secret), code, now)) return null;
      } catch {
        return null;
      }
    }
    return { id: admin.id, email: admin.email };
  }

  function loginKeys(email, address) {
    return [email, address]
      .filter(Boolean)
      .map((value) =>
        createHash('sha256').update(String(value).trim().toLowerCase()).digest('hex'),
      );
  }

  function loginAllowed(email, address, now = Date.now()) {
    return loginKeys(email, address).every((key) => {
      const row = db
        .prepare(
          'SELECT failures, window_started_at FROM admin_login_attempts WHERE identifier_hash = ?',
        )
        .get(key);
      return !row || now - row.window_started_at >= 15 * 60 * 1000 || row.failures < 5;
    });
  }

  function recordLoginFailure(email, address, now = Date.now()) {
    for (const key of loginKeys(email, address)) {
      const row = db
        .prepare(
          'SELECT failures, window_started_at FROM admin_login_attempts WHERE identifier_hash = ?',
        )
        .get(key);
      if (!row || now - row.window_started_at >= 15 * 60 * 1000) {
        db.prepare(
          `INSERT INTO admin_login_attempts (identifier_hash, failures, window_started_at)
          VALUES (?, 1, ?) ON CONFLICT(identifier_hash) DO UPDATE SET failures = 1, window_started_at = excluded.window_started_at`,
        ).run(key, now);
      } else {
        db.prepare(
          'UPDATE admin_login_attempts SET failures = failures + 1 WHERE identifier_hash = ?',
        ).run(key);
      }
    }
  }

  function clearLoginFailures(email, address) {
    for (const key of loginKeys(email, address)) {
      db.prepare('DELETE FROM admin_login_attempts WHERE identifier_hash = ?').run(key);
    }
  }

  function createSession(adminId, now = Date.now()) {
    const token = randomBytes(32).toString('hex');
    const hash = createHash('sha256').update(token).digest('hex');
    db.prepare(
      `INSERT INTO admin_sessions (token_hash, admin_id, created_at, last_seen_at, expires_at)
      VALUES (?, ?, ?, ?, ?)`,
    ).run(hash, adminId, now, now, now + ABSOLUTE_MS);
    return token;
  }

  function getSession(token, now = Date.now()) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
    const hash = createHash('sha256').update(token).digest('hex');
    const session = db
      .prepare(
        `SELECT s.admin_id AS id, a.email, s.last_seen_at, s.expires_at
      FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id
      WHERE s.token_hash = ? AND a.active = 1`,
      )
      .get(hash);
    if (!session || session.expires_at <= now || session.last_seen_at + IDLE_MS <= now) {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(hash);
      return null;
    }
    db.prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE token_hash = ?').run(now, hash);
    return { id: session.id, email: session.email };
  }

  function revokeSession(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return;
    db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(
      createHash('sha256').update(token).digest('hex'),
    );
  }

  function listAudit({ limit = 50, before = null } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const rows =
      before === null
        ? db
            .prepare(
              `SELECT id, admin_id AS adminId, action, target, outcome, summary, created_at AS createdAt
          FROM admin_audit ORDER BY id DESC LIMIT ?`,
            )
            .all(safeLimit)
        : db
            .prepare(
              `SELECT id, admin_id AS adminId, action, target, outcome, summary, created_at AS createdAt
          FROM admin_audit WHERE id < ? ORDER BY id DESC LIMIT ?`,
            )
            .all(Number(before), safeLimit);
    return rows.map((row) => ({ ...row }));
  }

  return {
    getDefaultLimit,
    getSummaryTemplate,
    setSummaryTemplate,
    setDefaultLimit,
    listStudents,
    getStudent,
    setStudentSuspended,
    setStudentLimitOverride,
    getEffectiveLimit,
    recordOperationalEvent,
    getAnalytics,
    provisionOwner,
    resetOwnerMfa,
    resetOwnerMfaForDevelopment,
    authenticate,
    loginAllowed,
    recordLoginFailure,
    clearLoginFailures,
    createSession,
    getSession,
    revokeSession,
    recordAudit,
    listAudit,
    close: () => db.close(),
  };
}
