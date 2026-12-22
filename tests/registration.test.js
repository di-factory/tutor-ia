import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccounts } from '../src/accounts.js';
import { createRegistration } from '../src/registration.js';

const details = {
  email: 'student@example.test',
  parentEmail: 'parent@example.test',
  grade: '6',
  password: 'a-strong-passphrase',
};

test('registration requests parent approval and student can sign in while pending', async () => {
  const accounts = createAccounts();
  try {
    let delivery;
    const registration = createRegistration({
      accounts,
      sendApprovalEmail: async (value) => {
        delivery = value;
      },
    });
    const result = await registration.register(details);
    assert.equal(result.approvalEmailSent, true);
    assert.equal(delivery.to, details.parentEmail);
    const login = registration.signIn(details.email, details.password);
    assert.equal(login.student.approved, false);
    assert.equal(accounts.getSession(login.sessionToken).id, result.student.id);
    assert.equal(registration.signIn(details.email, 'incorrect'), null);
  } finally {
    accounts.close();
  }
});

test('failed email leaves account pending and allows authenticated retry', async () => {
  const accounts = createAccounts();
  try {
    let fail = true;
    const registration = createRegistration({
      accounts,
      sendApprovalEmail: async () => {
        if (fail) throw new Error('delivery failed');
      },
    });
    const result = await registration.register(details);
    assert.equal(result.approvalEmailSent, false);
    const login = registration.signIn(details.email, details.password);
    assert.equal(login.student.approved, false);
    assert.equal(await registration.resendApproval('invalid'), false);
    fail = false;
    assert.equal(await registration.resendApproval(login.sessionToken), true);
  } finally {
    accounts.close();
  }
});
