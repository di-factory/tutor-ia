import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createOpenAICompletion } from '../src/openai-api.js';
import { createParentConnection } from '../src/parent-connection.js';

const encryptionKey = 'ab'.repeat(32);

test('parent API keys are encrypted at rest, isolated, and connected by a one-use email token', async () => {
  let email;
  const connection = createParentConnection({ encryptionKey });
  try {
    await connection.requestConnection(1, 'parent@example.test', async (value) => {
      email = value;
    });
    assert.equal(email.to, 'parent@example.test');
    const key = 'sk-parent-secret-api-key-1234567890';
    assert.equal(connection.setForStudent(email.token, key), true);
    assert.equal(connection.getForStudent(1).apiKey, key);
    assert.equal(connection.getForStudent(2), null);
    assert.equal(connection.setForStudent(email.token, key), false);
    assert.equal(connection.disconnectWithToken(email.token), false);
  } finally {
    connection.close();
  }
});

test('parent connection tokens expire and connection storage does not contain plaintext keys', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-parent-key-'));
  const filename = join(directory, 'connections.sqlite');
  let email;
  const connection = createParentConnection({ filename, encryptionKey });
  try {
    await connection.requestConnection(
      1,
      'parent@example.test',
      async (value) => {
        email = value;
      },
      1000,
    );
    assert.equal(connection.setForStudent(email.token, 'short', 86401000), false);
    await connection.requestConnection(
      1,
      'parent@example.test',
      async (value) => {
        email = value;
      },
      2000,
    );
    const key = 'sk-parent-secret-api-key-1234567890';
    assert.equal(connection.setForStudent(email.token, key, 2000), true);
    assert.equal(connection.getForStudent(1).apiKey, key);
    const stored = new DatabaseSync(filename);
    try {
      const ciphertext = stored
        .prepare('SELECT ciphertext FROM parent_connections')
        .get().ciphertext;
      assert.equal(ciphertext.includes(key), false);
    } finally {
      stored.close();
    }
  } finally {
    connection.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Responses adapter sends the parent key only as authorization and disables response storage', async () => {
  let call;
  const complete = createOpenAICompletion({
    model: 'test-model',
    request: async (...args) => {
      call = args;
      return {
        ok: true,
        json: async () => ({
          output: [{ type: 'message', content: [{ type: 'output_text', text: 'Try this hint.' }] }],
        }),
      };
    },
  });
  const result = await complete({
    instruction: 'Tutor with hints.',
    context: { grade: '6', subject: 'maths', topic: 'Fractions' },
    messages: [{ role: 'user', content: 'Help me.' }],
    connection: { provider: 'openai-api', apiKey: 'sk-parent-secret-api-key' },
  });
  assert.equal(result, 'Try this hint.');
  assert.equal(call[1].headers.Authorization, 'Bearer sk-parent-secret-api-key');
  const requestBody = JSON.parse(call[1].body);
  assert.equal(requestBody.store, false);
  assert.equal(JSON.stringify(requestBody).includes('sk-parent-secret-api-key'), false);
});

test('Responses adapter reports rejected parent credentials for disconnection handling', async () => {
  const complete = createOpenAICompletion({
    model: 'test-model',
    request: async () => ({ ok: false, status: 401 }),
  });
  await assert.rejects(
    complete({
      instruction: 'Tutor with hints.',
      context: { grade: '6', subject: 'maths', topic: 'Fractions' },
      messages: [],
      connection: { provider: 'openai-api', apiKey: 'sk-invalid-parent-key' },
    }),
    { code: 'PARENT_CONNECTION_REVOKED' },
  );
});
