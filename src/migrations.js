import { DatabaseSync } from 'node:sqlite';

const CURRENT_VERSION = 8;

export function migrateDatabase(database) {
  const ownsConnection = typeof database === 'string';
  const db = ownsConnection ? new DatabaseSync(database) : database;
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const { user_version: version } = db.prepare('PRAGMA user_version').get();
    if (version > CURRENT_VERSION) throw new Error('Database schema is newer than this app.');
    if (version < 1) {
      const studentTable = db
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'students'")
        .get();
      if (!studentTable) throw new Error('Student schema must be initialized before migrations.');
      db.exec('BEGIN IMMEDIATE');
      try {
        const columns = new Set(
          db
            .prepare('PRAGMA table_info(students)')
            .all()
            .map((c) => c.name),
        );
        if (!columns.has('suspended')) {
          db.exec('ALTER TABLE students ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0');
        }
        if (!columns.has('daily_limit_override')) {
          db.exec('ALTER TABLE students ADD COLUMN daily_limit_override INTEGER');
        }
        db.exec(`
          CREATE TABLE admin_users (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            password_salt TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            totp_secret TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            created_at INTEGER NOT NULL
          );
          CREATE TABLE admin_sessions (
            token_hash TEXT PRIMARY KEY,
            admin_id INTEGER NOT NULL REFERENCES admin_users(id),
            created_at INTEGER NOT NULL,
            last_seen_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL
          );
          CREATE TABLE admin_audit (
            id INTEGER PRIMARY KEY,
            admin_id INTEGER,
            action TEXT NOT NULL,
            target TEXT,
            outcome TEXT NOT NULL,
            summary TEXT NOT NULL,
            created_at INTEGER NOT NULL
          );
          CREATE INDEX admin_audit_recent ON admin_audit(created_at DESC, id DESC);
          CREATE TABLE platform_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
          );
          CREATE TABLE operational_events (
            id INTEGER PRIMARY KEY,
            student_id INTEGER NOT NULL,
            event_type TEXT NOT NULL,
            subject TEXT,
            topic TEXT,
            grade TEXT,
            created_at INTEGER NOT NULL
          );
          CREATE INDEX operational_events_time ON operational_events(created_at);
          CREATE INDEX operational_events_type_time ON operational_events(event_type, created_at);
        `);
        db.exec('PRAGMA user_version = 1; COMMIT;');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    const currentVersion = db.prepare('PRAGMA user_version').get().user_version;
    if (currentVersion < 2) {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec(`CREATE TABLE admin_login_attempts (
          identifier_hash TEXT PRIMARY KEY,
          failures INTEGER NOT NULL,
          window_started_at INTEGER NOT NULL
        );
        PRAGMA user_version = 2;
        COMMIT;`);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    const latestVersion = db.prepare('PRAGMA user_version').get().user_version;
    if (latestVersion < 3) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const columns = new Set(
          db
            .prepare('PRAGMA table_info(students)')
            .all()
            .map((c) => c.name),
        );
        if (!columns.has('registered_at')) {
          db.exec('ALTER TABLE students ADD COLUMN registered_at INTEGER NOT NULL DEFAULT 0');
        }
        db.exec('PRAGMA user_version = 3; COMMIT;');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    const migratedVersion = db.prepare('PRAGMA user_version').get().user_version;
    if (migratedVersion < 4) {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec(`CREATE TABLE password_reset_tokens (
          student_id INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE password_recovery_attempts (
          email_hash TEXT PRIMARY KEY,
          attempts INTEGER NOT NULL,
          window_started_at INTEGER NOT NULL
        );
        PRAGMA user_version = 4;
        COMMIT;`);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    const parentVersion = db.prepare('PRAGMA user_version').get().user_version;
    if (parentVersion < 5) {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec(`CREATE TABLE parent_access_tokens (
          parent_email TEXT PRIMARY KEY,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE parent_sessions (
          token_hash TEXT PRIMARY KEY,
          parent_email TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE parent_access_attempts (
          email_hash TEXT PRIMARY KEY,
          attempts INTEGER NOT NULL,
          window_started_at INTEGER NOT NULL
        );
        PRAGMA user_version = 5;
        COMMIT;`);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    const summaryVersion = db.prepare('PRAGMA user_version').get().user_version;
    if (summaryVersion < 6) {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec(`CREATE TABLE session_summaries (
          conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
          student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
          content TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX session_summaries_student_recent
          ON session_summaries(student_id, created_at DESC);
        PRAGMA user_version = 6;
        COMMIT;`);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    const planVersion = db.prepare('PRAGMA user_version').get().user_version;
    if (planVersion < 7) {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec(`CREATE TABLE study_plans (
          id INTEGER PRIMARY KEY,
          student_id INTEGER NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
          goal TEXT NOT NULL,
          target_date TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE study_plan_sessions (
          id INTEGER PRIMARY KEY,
          plan_id INTEGER NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
          week_number INTEGER NOT NULL,
          title TEXT NOT NULL,
          topic TEXT NOT NULL,
          completed INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX study_plan_sessions_plan ON study_plan_sessions(plan_id, week_number, id);
        PRAGMA user_version = 7;
        COMMIT;`);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    const reminderVersion = db.prepare('PRAGMA user_version').get().user_version;
    if (reminderVersion < 8) {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec(`CREATE TABLE student_email_verifications (
          student_id INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at INTEGER NOT NULL,
          verified_at INTEGER
        );
        CREATE TABLE study_reminder_preferences (
          student_id INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
          days_json TEXT NOT NULL,
          local_time TEXT NOT NULL,
          paused INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE reminder_occurrences (
          student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
          occurrence_key TEXT NOT NULL,
          attempted_at INTEGER NOT NULL,
          PRIMARY KEY (student_id, occurrence_key)
        );
        PRAGMA user_version = 8;
        COMMIT;`);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    return { version: CURRENT_VERSION };
  } finally {
    if (ownsConnection) db.close();
  }
}
