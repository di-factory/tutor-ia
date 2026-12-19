import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createApprovalMailer,
  createStudentEmailVerificationMailer,
  createStudyReminderMailer,
} from '../src/approval-email.js';

test('approval email contains a link on the configured origin', async () => {
  let delivered;
  const mail = createApprovalMailer({
    baseUrl: 'https://tutor.example.test',
    deliver: async (message) => {
      delivered = message;
    },
  });
  const token = 'a'.repeat(64);
  await mail({ to: 'parent@example.test', token });
  assert.equal(delivered.to, 'parent@example.test');
  assert.match(
    delivered.text,
    new RegExp(`https://tutor\\.example\\.test/approve\\?token=${token}`),
  );
});

test('approval email rejects unsafe base URLs and malformed tokens', async () => {
  assert.throws(() => createApprovalMailer({ baseUrl: 'javascript:alert(1)' }));
  const mail = createApprovalMailer({
    baseUrl: 'https://tutor.example.test',
    deliver: async () => {},
  });
  await assert.rejects(mail({ to: 'parent@example.test', token: 'invalid' }));
});

test('student verification links go to the student and reminder email contains no conversation content', async () => {
  const messages = [];
  const verify = createStudentEmailVerificationMailer({
    baseUrl: 'https://tutor.example.test',
    deliver: async (message) => messages.push(message),
  });
  await verify({ to: 'student@example.test', token: 'b'.repeat(64) });
  assert.equal(messages[0].to, 'student@example.test');
  assert.match(messages[0].text, /\/verify-email\?token=/);
  const reminder = createStudyReminderMailer({
    deliver: async (message) => messages.push(message),
  });
  await reminder({ to: 'parent@example.test' });
  assert.equal(messages[1].to, 'parent@example.test');
  assert.doesNotMatch(messages[1].text, /conversation|question|answer/i);
});
