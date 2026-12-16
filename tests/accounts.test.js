import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccounts } from '../src/accounts.js';

test('registration validates required details and starts with approval pending', () => {
  const accounts = createAccounts();
  try {
    assert.throws(() => accounts.register({ email: 'invalid' }), /valid email/);
    const student = accounts.register({
      email: 'STUDENT@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-strong-passphrase',
    });
    assert.equal(student.approved, false);
    assert.equal(accounts.authenticate('student@example.test', 'wrong-password'), null);
    assert.equal(
      accounts.authenticate('student@example.test', 'a-strong-passphrase').approved,
      false,
    );
  } finally {
    accounts.close();
  }
});

test('student accounts are distinct and email addresses cannot be reused', () => {
  const accounts = createAccounts();
  try {
    const details = {
      parentEmail: 'parent@example.test',
      grade: '7',
      password: 'a-strong-passphrase',
    };
    const first = accounts.register({ ...details, email: 'one@example.test' });
    const second = accounts.register({ ...details, email: 'two@example.test' });
    assert.notEqual(first.id, second.id);
    assert.throws(() => accounts.register({ ...details, email: 'ONE@example.test' }));
  } finally {
    accounts.close();
  }
});

test('approval tokens expire, are single-use, and are sent to the parent', async () => {
  const accounts = createAccounts();
  try {
    const student = accounts.register({
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-strong-passphrase',
    });
    let delivery;
    await accounts.sendApproval(
      student.id,
      async (message) => {
        delivery = message;
      },
      {
        now: 1000,
        lifetimeMs: 100,
      },
    );
    assert.equal(delivery.to, 'parent@example.test');
    assert.equal(accounts.approve('invalid', 1050), false);
    assert.equal(accounts.approve(delivery.token, 1100), false);
    await accounts.sendApproval(
      student.id,
      async (message) => {
        delivery = message;
      },
      {
        now: 2000,
        lifetimeMs: 100,
      },
    );
    assert.equal(accounts.approve(delivery.token, 2050), true);
    assert.equal(accounts.approve(delivery.token, 2050), false);
    assert.equal(
      accounts.authenticate('student@example.test', 'a-strong-passphrase').approved,
      true,
    );
  } finally {
    accounts.close();
  }
});

test('failed email delivery does not leave a usable approval token', async () => {
  const accounts = createAccounts();
  try {
    const student = accounts.register({
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-strong-passphrase',
    });
    let token;
    await assert.rejects(
      accounts.sendApproval(student.id, async (message) => {
        token = message.token;
        throw new Error('delivery failed');
      }),
      /delivery failed/,
    );
    assert.equal(accounts.approve(token), false);
    assert.equal(
      accounts.authenticate('student@example.test', 'a-strong-passphrase').approved,
      false,
    );
  } finally {
    accounts.close();
  }
});
