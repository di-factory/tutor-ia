import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createResendDelivery } from '../src/resend.js';

test('delivery sends the approval message to Resend without exposing the key', async () => {
  let call;
  const send = createResendDelivery({
    apiKey: 'test-key',
    from: 'Tutor <tutor@example.test>',
    request: async (url, options) => {
      call = { url, options };
      return { ok: true };
    },
  });
  await send({ to: 'parent@example.test', subject: 'Approval', text: 'Approve here' });
  assert.equal(call.url, 'https://api.resend.com/emails');
  assert.equal(call.options.headers.Authorization, 'Bearer test-key');
  assert.deepEqual(JSON.parse(call.options.body), {
    from: 'Tutor <tutor@example.test>',
    to: ['parent@example.test'],
    subject: 'Approval',
    text: 'Approve here',
  });
});

test('delivery reports failures without exposing provider response or credentials', async () => {
  const send = createResendDelivery({
    apiKey: 'test-key',
    from: 'tutor@example.test',
    request: async () => ({ ok: false }),
  });
  await assert.rejects(
    send({ to: 'parent@example.test', subject: 'Approval', text: 'text' }),
    /Email service rejected/,
  );
  const networkFailure = createResendDelivery({
    apiKey: 'test-key',
    from: 'tutor@example.test',
    request: async () => {
      throw new Error('private details');
    },
  });
  await assert.rejects(
    networkFailure({ to: 'parent@example.test', subject: 'Approval', text: 'text' }),
    (error) => !error.message.includes('private'),
  );
});
