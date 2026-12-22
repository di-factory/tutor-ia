import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { isValidSessionSummary } from './summary-template.js';

export function createLearningRecords({ filename = ':memory:', accounts, conversations } = {}) {
  if (!accounts || !conversations) throw new Error('Account and conversation stores are required.');
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(`CREATE TABLE IF NOT EXISTS session_summaries (
    conversation_id TEXT PRIMARY KEY,
    student_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS session_summaries_student_recent
    ON session_summaries(student_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS study_plans (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL UNIQUE,
    goal TEXT NOT NULL,
    target_date TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS study_plan_sessions (
    id INTEGER PRIMARY KEY,
    plan_id INTEGER NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
    week_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    topic TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS study_plan_sessions_plan ON study_plan_sessions(plan_id, week_number, id);
  CREATE TABLE IF NOT EXISTS student_email_verifications (
    student_id INTEGER PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    verified_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS study_reminder_preferences (
    student_id INTEGER PRIMARY KEY,
    days_json TEXT NOT NULL,
    local_time TEXT NOT NULL,
    paused INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reminder_occurrences (
    student_id INTEGER NOT NULL,
    occurrence_key TEXT NOT NULL,
    attempted_at INTEGER NOT NULL,
    PRIMARY KEY (student_id, occurrence_key)
  )`);

  function conversationFor(studentId, conversationId) {
    return conversations.list(studentId).find((conversation) => conversation.id === conversationId);
  }

  function readSummary(studentId, conversationId) {
    const conversation = conversationFor(studentId, conversationId);
    if (!conversation) return null;
    const summary = db
      .prepare(
        'SELECT content, created_at AS createdAt FROM session_summaries WHERE conversation_id = ? AND student_id = ?',
      )
      .get(conversationId, studentId);
    return summary
      ? {
          conversationId,
          subject: conversation.subject,
          topic: conversation.topic,
          content: summary.content,
          createdAt: summary.createdAt,
        }
      : null;
  }

  function listSummariesForStudent(studentId) {
    return conversations
      .list(studentId)
      .map((conversation) => readSummary(studentId, conversation.id))
      .filter(Boolean);
  }

  function saveSummary(studentId, conversationId, content, now = Date.now()) {
    if (!isValidSessionSummary(content)) throw new Error('Summary is missing a required section.');
    if (!conversationFor(studentId, conversationId)) return null;
    db.prepare(
      'INSERT OR IGNORE INTO session_summaries (conversation_id, student_id, content, created_at) VALUES (?, ?, ?, ?)',
    ).run(conversationId, studentId, content.trim(), now);
    return readSummary(studentId, conversationId);
  }

  function listSummariesForParent(parentEmail, studentId) {
    if (!accounts.getApprovedStudentForParent(parentEmail, studentId)) return [];
    return listSummariesForStudent(studentId);
  }

  function readPlan(studentId) {
    const plan = db
      .prepare(
        'SELECT id, student_id AS studentId, goal, target_date AS targetDate, updated_at AS updatedAt FROM study_plans WHERE student_id = ?',
      )
      .get(studentId);
    if (!plan) return null;
    const sessions = db
      .prepare(
        `SELECT id, week_number AS weekNumber, title, topic, completed
      FROM study_plan_sessions WHERE plan_id = ? ORDER BY week_number, id`,
      )
      .all(plan.id)
      .map((session) => ({ ...session, completed: Boolean(session.completed) }));
    return { ...plan, sessions };
  }

  function savePlan(studentId, { goal, targetDate, sessions }, now = Date.now()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO study_plans (student_id, goal, target_date, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(student_id) DO UPDATE SET goal = excluded.goal, target_date = excluded.target_date, updated_at = excluded.updated_at`,
      ).run(studentId, goal.trim(), targetDate, now);
      const plan = db.prepare('SELECT id FROM study_plans WHERE student_id = ?').get(studentId);
      db.prepare('DELETE FROM study_plan_sessions WHERE plan_id = ?').run(plan.id);
      const insert = db.prepare(
        'INSERT INTO study_plan_sessions (plan_id, week_number, title, topic, completed) VALUES (?, ?, ?, ?, ?)',
      );
      for (const session of sessions) {
        insert.run(
          plan.id,
          session.weekNumber,
          session.title.trim(),
          session.topic.trim(),
          session.completed ? 1 : 0,
        );
      }
      db.exec('COMMIT');
      return readPlan(studentId);
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function setPlanSessionCompleted(studentId, sessionId, completed) {
    const result = db
      .prepare(
        `UPDATE study_plan_sessions SET completed = ?
      WHERE id = ? AND plan_id = (SELECT id FROM study_plans WHERE student_id = ?)`,
      )
      .run(completed ? 1 : 0, sessionId, studentId);
    return result.changes === 1 ? readPlan(studentId) : null;
  }

  function getPlanForParent(parentEmail, studentId) {
    return accounts.getApprovedStudentForParent(parentEmail, studentId)
      ? readPlan(studentId)
      : null;
  }

  async function requestStudentEmailVerification(studentId, email, sendEmail, now = Date.now()) {
    if (
      !Number.isSafeInteger(studentId) ||
      studentId < 1 ||
      typeof email !== 'string' ||
      typeof sendEmail !== 'function'
    )
      return false;
    const existing = db
      .prepare(
        'SELECT verified_at AS verifiedAt FROM student_email_verifications WHERE student_id = ?',
      )
      .get(studentId);
    if (existing?.verifiedAt) return true;
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    db.prepare(
      `INSERT INTO student_email_verifications (student_id, token_hash, expires_at, verified_at)
      VALUES (?, ?, ?, NULL) ON CONFLICT(student_id) DO UPDATE SET token_hash = excluded.token_hash,
      expires_at = excluded.expires_at, verified_at = NULL`,
    ).run(studentId, tokenHash, now + 60 * 60 * 1000);
    try {
      await sendEmail({ to: email, token });
      return true;
    } catch (error) {
      db.prepare(
        'DELETE FROM student_email_verifications WHERE student_id = ? AND token_hash = ?',
      ).run(studentId, tokenHash);
      throw error;
    }
  }

  function verifyStudentEmail(token, now = Date.now()) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return false;
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const result = db
      .prepare(
        `UPDATE student_email_verifications SET verified_at = ?, token_hash = ?, expires_at = ?
      WHERE token_hash = ? AND expires_at > ? AND verified_at IS NULL`,
      )
      .run(now, randomBytes(32).toString('hex'), now, tokenHash, now);
    return result.changes === 1;
  }

  function saveReminderPreferences(studentId, { days, localTime }, now = Date.now()) {
    if (
      !Array.isArray(days) ||
      !days.length ||
      days.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
      typeof localTime !== 'string' ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(localTime)
    ) {
      throw new Error('Invalid reminder schedule.');
    }
    db.prepare(
      `INSERT INTO study_reminder_preferences (student_id, days_json, local_time, paused, updated_at)
      VALUES (?, ?, ?, 0, ?) ON CONFLICT(student_id) DO UPDATE SET days_json = excluded.days_json,
      local_time = excluded.local_time, updated_at = excluded.updated_at`,
    ).run(studentId, JSON.stringify([...new Set(days)].sort()), localTime, now);
    return getReminderPreferences(studentId);
  }

  function getReminderPreferences(studentId) {
    const row = db
      .prepare(
        `SELECT p.days_json AS daysJson, p.local_time AS localTime, p.paused,
      v.verified_at AS verifiedAt FROM study_reminder_preferences p
      LEFT JOIN student_email_verifications v ON v.student_id = p.student_id WHERE p.student_id = ?`,
      )
      .get(studentId);
    return row
      ? {
          days: JSON.parse(row.daysJson),
          localTime: row.localTime,
          paused: Boolean(row.paused),
          studentEmailVerified: Boolean(row.verifiedAt),
        }
      : null;
  }

  function setRemindersPausedByParent(parentEmail, studentId, paused, now = Date.now()) {
    if (!accounts.getApprovedStudentForParent(parentEmail, studentId)) return null;
    db.prepare(
      `INSERT INTO study_reminder_preferences (student_id, days_json, local_time, paused, updated_at)
      VALUES (?, '[]', '17:00', ?, ?) ON CONFLICT(student_id) DO UPDATE SET paused = excluded.paused, updated_at = excluded.updated_at`,
    ).run(studentId, paused ? 1 : 0, now);
    return getReminderPreferences(studentId);
  }

  function getReminderPreferencesForParent(parentEmail, studentId) {
    return accounts.getApprovedStudentForParent(parentEmail, studentId)
      ? getReminderPreferences(studentId)
      : null;
  }

  function listReminderSchedules() {
    return db
      .prepare(
        `SELECT s.id AS studentId, s.email AS studentEmail, s.parent_email AS parentEmail,
      p.days_json AS daysJson, p.local_time AS localTime, p.paused,
      v.verified_at AS verifiedAt FROM study_reminder_preferences p
      JOIN students s ON s.id = p.student_id LEFT JOIN student_email_verifications v ON v.student_id = s.id
      WHERE s.approved = 1 AND s.suspended = 0 AND json_array_length(p.days_json) > 0`,
      )
      .all()
      .map((row) => ({
        ...row,
        days: JSON.parse(row.daysJson),
        paused: Boolean(row.paused),
        studentEmailVerified: Boolean(row.verifiedAt),
      }));
  }

  function claimReminderOccurrence(studentId, occurrenceKey, now = Date.now()) {
    const result = db
      .prepare(
        'INSERT OR IGNORE INTO reminder_occurrences (student_id, occurrence_key, attempted_at) VALUES (?, ?, ?)',
      )
      .run(studentId, occurrenceKey, now);
    return result.changes === 1;
  }

  return {
    saveSummary,
    getSummaryForStudent: readSummary,
    listSummariesForStudent,
    listSummariesForParent,
    getPlanForStudent: readPlan,
    getPlanForParent,
    savePlan,
    setPlanSessionCompleted,
    requestStudentEmailVerification,
    verifyStudentEmail,
    saveReminderPreferences,
    getReminderPreferences,
    setRemindersPausedByParent,
    getReminderPreferencesForParent,
    listReminderSchedules,
    claimReminderOccurrence,
    close: () => db.close(),
  };
}
