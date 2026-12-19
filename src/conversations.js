import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export function createConversations(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    student_id INTEGER NOT NULL,
    subject TEXT NOT NULL,
    topic TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('student', 'tutor')),
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );`);

  function create(studentId, subject, topic, now = Date.now()) {
    if (
      !Number.isSafeInteger(studentId) ||
      studentId < 1 ||
      !['maths', 'english'].includes(subject) ||
      typeof topic !== 'string' ||
      !topic.trim() ||
      topic.trim().length > 120
    ) {
      throw new Error('A valid subject and topic are required.');
    }
    const conversation = { id: randomUUID(), subject, topic: topic.trim(), createdAt: now };
    db.prepare(
      'INSERT INTO conversations (id, student_id, subject, topic, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(conversation.id, studentId, subject, conversation.topic, now);
    return conversation;
  }

  function list(studentId) {
    return db
      .prepare(
        'SELECT id, subject, topic, created_at AS createdAt FROM conversations WHERE student_id = ? ORDER BY created_at DESC, id',
      )
      .all(studentId)
      .map((row) => ({ ...row }));
  }

  function get(studentId, id) {
    const conversation = db
      .prepare(
        'SELECT id, subject, topic, created_at AS createdAt FROM conversations WHERE id = ? AND student_id = ?',
      )
      .get(id, studentId);
    if (!conversation) return null;
    const messages = db
      .prepare(
        'SELECT role, content, created_at AS createdAt FROM messages WHERE conversation_id = ? ORDER BY id',
      )
      .all(id)
      .map((row) => ({ ...row }));
    return { ...conversation, messages };
  }

  function appendExchange(studentId, id, question, answer, now = Date.now()) {
    if (
      ![question, answer].every(
        (text) => typeof text === 'string' && text.trim() && text.length <= 8192,
      )
    ) {
      throw new Error('Messages must contain 1 to 8192 characters.');
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!get(studentId, id)) {
        db.exec('ROLLBACK');
        return false;
      }
      const insert = db.prepare(
        'INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)',
      );
      insert.run(id, 'student', question.trim(), now);
      insert.run(id, 'tutor', answer.trim(), now);
      db.exec('COMMIT');
      return true;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return { create, list, get, appendExchange, close: () => db.close() };
}
