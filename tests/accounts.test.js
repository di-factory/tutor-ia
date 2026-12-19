import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAccounts } from '../src/accounts.js';

test('registration validates required details and starts with approval pending', () => {
  const accounts = createAccounts();
  try {
    assert.throws(() => accounts.register({ email: 'invalid' }), /valid email/);
    assert.throws(
      () =>
        accounts.register({
          email: 'student@example.test',
          parentEmail: 'parent@example.test',
          grade: '13',
          password: 'a-strong-passphrase',
        }),
      /valid email/,
    );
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

test('sessions identify only their own student, expire, and can be revoked', () => {
  const accounts = createAccounts();
  try {
    const details = {
      parentEmail: 'parent@example.test',
      grade: '7',
      password: 'a-strong-passphrase',
    };
    const first = accounts.register({ ...details, email: 'one@example.test' });
    const second = accounts.register({ ...details, email: 'two@example.test' });
    const firstToken = accounts.createSession(first.id, { now: 1000, lifetimeMs: 100 });
    const secondToken = accounts.createSession(second.id, { now: 1000, lifetimeMs: 100 });
    assert.equal(accounts.getSession(firstToken, 1050).id, first.id);
    assert.equal(accounts.getSession(secondToken, 1050).id, second.id);
    assert.equal(accounts.getSession(firstToken, 1100), null);
    accounts.revokeSession(secondToken);
    assert.equal(accounts.getSession(secondToken, 1050), null);
    assert.equal(accounts.getSession('invalid', 1050), null);
  } finally {
    accounts.close();
  }
});

test('accounts and sessions persist across database reopen', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-accounts-'));
  const filename = join(directory, 'accounts.sqlite');
  try {
    const first = createAccounts(filename);
    const student = first.register({
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-strong-passphrase',
    });
    const token = first.createSession(student.id);
    first.close();

    const reopened = createAccounts(filename);
    try {
      assert.equal(
        reopened.authenticate('student@example.test', 'a-strong-passphrase').id,
        student.id,
      );
      assert.equal(reopened.getSession(token).id, student.id);
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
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
