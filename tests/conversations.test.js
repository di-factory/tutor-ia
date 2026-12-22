import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createConversations } from '../src/conversations.js';

test('conversations persist, resume in order and are private to the student', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-conversations-'));
  const filename = join(directory, 'conversations.sqlite');
  try {
    let store = createConversations(filename);
    const first = store.create(1, 'maths', 'Fractions', 1);
    store.create(2, 'english', 'Reading', 2);
    assert.equal(store.appendExchange(2, first.id, 'Hello', 'Hello'), false);
    assert.equal(
      store.appendExchange(1, first.id, 'What is one half?', 'What does half mean to you?', 3),
      true,
    );
    store.close();
    store = createConversations(filename);
    try {
      assert.equal(store.list(1).length, 1);
      assert.equal(store.get(2, first.id), null);
      assert.deepEqual(
        store.get(1, first.id).messages.map((message) => message.role),
        ['student', 'tutor'],
      );
      assert.equal(store.get(1, first.id).messages[1].content, 'What does half mean to you?');
    } finally {
      store.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('conversation creation and message exchanges reject invalid input', () => {
  const store = createConversations();
  try {
    assert.throws(() => store.create(1, 'history', 'Topic'));
    assert.throws(() => store.create(1, 'maths', ' '));
    const conversation = store.create(1, 'maths', 'Fractions');
    assert.throws(() => store.appendExchange(1, conversation.id, '', 'Answer'));
    assert.deepEqual(store.get(1, conversation.id).messages, []);
  } finally {
    store.close();
  }
});
