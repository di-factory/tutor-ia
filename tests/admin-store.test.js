import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAccounts } from '../src/accounts.js';
import { createAdminStore } from '../src/admin-store.js';
import { createTotpSecret, generateTotpCode } from '../src/totp.js';

test('global quota default initializes once and persists across restarts', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-admin-store-'));
  const filename = join(directory, 'accounts.sqlite');
  try {
    const accounts = createAccounts(filename);
    accounts.close();
    const first = createAdminStore(filename, { defaultLimit: 7 });
    assert.equal(first.getDefaultLimit(), 7);
    first.setDefaultLimit(12, 1000);
    first.close();

    const reopened = createAdminStore(filename, { defaultLimit: 3 });
    assert.equal(reopened.getDefaultLimit(), 12);
    assert.throws(() => reopened.setDefaultLimit(0), /from 1 to 1000/);
    reopened.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('owner MFA is required and recovery revokes sessions and records an audit event', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-admin-auth-'));
  const filename = join(directory, 'accounts.sqlite');
  const now = 1_800_000_000_000;
  const encryptionKey = 'ab'.repeat(32);
  try {
    const accounts = createAccounts(filename);
    const student = accounts.register({
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-very-strong-owner-passphrase',
    });
    accounts.close();
    const store = createAdminStore(filename, { encryptionKey });
    const secret = createTotpSecret();
    const owner = store.provisionOwner({
      email: 'owner@example.test',
      password: 'a-very-strong-owner-passphrase',
      totpSecret: secret,
      setupToken: 'owner-setup-recovery-token-with-entropy',
      now,
    });
    assert.equal(
      store.authenticate(owner.email, 'a-very-strong-owner-passphrase', '000000', now),
      null,
    );
    assert.equal(
      store.authenticate(
        student.email,
        'a-very-strong-owner-passphrase',
        generateTotpCode(secret, now),
        now,
      ),
      null,
    );
    assert.equal(
      store.authenticate(
        owner.email,
        'a-very-strong-owner-passphrase',
        generateTotpCode(secret, now),
        now,
      ).id,
      owner.id,
    );
    const session = store.createSession(owner.id, now);
    assert.equal(store.getSession(session, now + 1).id, owner.id);
    assert.equal(store.getSession(session, now + 30 * 60 * 1000 + 1), null);
    const secondSession = store.createSession(owner.id, now);
    for (let minute = 29; minute < 8 * 60; minute += 29) {
      assert.equal(store.getSession(secondSession, now + minute * 60 * 1000)?.id, owner.id);
    }
    assert.equal(store.getSession(secondSession, now + 8 * 60 * 60 * 1000 + 1), null);
    const thirdSession = store.createSession(owner.id, now + 9 * 60 * 60 * 1000);
    assert.throws(() =>
      store.resetOwnerMfa(owner.email, createTotpSecret(), 'wrong-token', now + 2),
    );
    store.resetOwnerMfa(
      owner.email,
      createTotpSecret(),
      'owner-setup-recovery-token-with-entropy',
      now + 2,
    );
    assert.equal(store.getSession(thirdSession, now + 9 * 60 * 60 * 1000 + 3), null);
    assert.equal(store.listAudit()[0].action, 'owner.mfa.reset');
    store.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
