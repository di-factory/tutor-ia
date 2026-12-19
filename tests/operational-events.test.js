import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { Duplex } from 'node:stream';
import { test } from 'node:test';
import { createAccounts } from '../src/accounts.js';
import { createApp } from '../src/app.js';
import { createConversations } from '../src/conversations.js';
import { createUsage } from '../src/usage.js';

async function request(app, method, path, body, cookie = '') {
  const server = createServer(app);
  const chunks = [];
  const socket = new Duplex({
    read() {},
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });
  const done = new Promise((resolve, reject) => {
    socket.on('finish', resolve);
    socket.on('error', reject);
  });
  server.emit('connection', socket);
  const data = body === undefined ? '' : JSON.stringify(body);
  socket.push(
    `${method} ${path} HTTP/1.1\r\nHost: example.test\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(data)}\r\nCookie: ${cookie}\r\n\r\n${data}`,
  );
  await done;
  const raw = Buffer.concat(chunks).toString();
  const [headers, payload] = raw.split('\r\n\r\n');
  return { status: Number(headers.split(' ')[1]), body: JSON.parse(payload) };
}

test('tutor requests emit only operational metadata for success, provider failure, and quota exhaustion', async () => {
  const accounts = createAccounts();
  const conversations = createConversations();
  const usage = createUsage({
    limit: 2,
    windowFor: (now) => ({
      start: now - (now % 86400000),
      resetAt: now - (now % 86400000) + 86400000,
    }),
  });
  const student = accounts.register({
    email: 'student@example.test',
    parentEmail: 'parent@example.test',
    grade: '7',
    password: 'a-strong-student-passphrase',
  });
  let token;
  await accounts.sendApproval(student.id, async ({ token: value }) => {
    token = value;
  });
  accounts.approve(token);
  const conversation = conversations.create(student.id, 'maths', 'Fractions');
  const events = [];
  let shouldFail = false;
  const app = createApp({
    accounts,
    conversations,
    usage,
    sendApprovalEmail: async () => {},
    parentConnection: { getForStudent: async () => ({ connected: true }) },
    answerQuestion: async () => {
      if (shouldFail) throw new Error('provider failure with potentially sensitive details');
      return 'A safe answer.';
    },
    recordOperationalEvent: (event) => events.push(event),
  });
  try {
    const cookie = `tutor_session=${accounts.createSession(student.id)}`;
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/tutor/conversations/${conversation.id}/messages`,
          { question: 'Private question content.' },
          cookie,
        )
      ).status,
      200,
    );
    shouldFail = true;
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/tutor/conversations/${conversation.id}/messages`,
          { question: 'Another private question.' },
          cookie,
        )
      ).status,
      503,
    );
    shouldFail = false;
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/tutor/conversations/${conversation.id}/messages`,
          { question: 'Third private question.' },
          cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/tutor/conversations/${conversation.id}/messages`,
          { question: 'Fourth private question.' },
          cookie,
        )
      ).status,
      429,
    );
    assert.deepEqual(
      events.map((event) => event.eventType),
      [
        'answer.success',
        'quota.used',
        'provider.failure',
        'answer.success',
        'quota.used',
        'quota.exhausted',
      ],
    );
    assert.ok(
      events.every(
        (event) =>
          event.studentId === student.id &&
          event.grade === '7' &&
          event.subject === 'maths' &&
          event.topic === 'Fractions',
      ),
    );
    assert.equal(JSON.stringify(events).includes('Private question content'), false);
    assert.equal(JSON.stringify(events).includes('A safe answer'), false);
    assert.equal(JSON.stringify(events).includes('potentially sensitive details'), false);
  } finally {
    usage.close();
    conversations.close();
    accounts.close();
  }
});
