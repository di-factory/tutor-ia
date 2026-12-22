import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { Duplex } from 'node:stream';
import { test } from 'node:test';
import { createAccounts } from '../src/accounts.js';
import { createAdminStore } from '../src/admin-store.js';
import { createApp } from '../src/app.js';
import { createConversations } from '../src/conversations.js';
import { createUsage } from '../src/usage.js';
import { createTotpSecret, generateTotpCode } from '../src/totp.js';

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
  return {
    status: Number(headers.split(' ')[1]),
    headers,
    body: /content-type: application\/json/i.test(headers) ? JSON.parse(payload) : payload,
  };
}

test('Admin login requires owner password and TOTP, sessions are separate, and attempts are throttled', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-admin-http-'));
  const filename = join(directory, 'accounts.sqlite');
  const encryptionKey = 'cd'.repeat(32);
  const accounts = createAccounts(filename);
  const adminStore = createAdminStore(filename, { encryptionKey });
  const secret = createTotpSecret();
  const owner = adminStore.provisionOwner({
    email: 'owner@example.test',
    password: 'a-very-strong-owner-passphrase',
    totpSecret: secret,
    setupToken: 'another-long-one-time-setup-recovery-token',
  });
  const student = accounts.register({
    email: 'student@example.test',
    parentEmail: 'parent@example.test',
    grade: '6',
    password: 'student-password-long-enough',
  });
  const studentCookie = `tutor_session=${accounts.createSession(student.id)}`;
  const app = createApp({ accounts, adminStore, sendApprovalEmail: async () => {} });
  try {
    const deniedStudent = await request(app, 'GET', '/api/admin/session', undefined, studentCookie);
    assert.equal(deniedStudent.status, 401);
    const noCode = await request(app, 'POST', '/api/admin/login', {
      email: owner.email,
      password: 'a-very-strong-owner-passphrase',
      code: '000000',
    });
    assert.equal(noCode.status, 401);
    const login = await request(app, 'POST', '/api/admin/login', {
      email: owner.email,
      password: 'a-very-strong-owner-passphrase',
      code: generateTotpCode(secret),
    });
    assert.equal(login.status, 200);
    assert.match(login.headers, /set-cookie: tutor_admin_session=/i);
    assert.match(login.headers, /httponly/i);
    assert.match(login.headers, /samesite=strict/i);
    const adminCookie = /tutor_admin_session=[a-f0-9]{64}/.exec(login.headers)[0];
    const template = await request(
      app,
      'GET',
      '/api/admin/settings/summary-template',
      undefined,
      adminCookie,
    );
    assert.equal(template.status, 200);
    assert.match(template.body.markdown, /## What we studied/);
    const updatedTemplate = `${template.body.markdown}\n\n## Optional notes\nUse a short note.`;
    const savedTemplate = await request(
      app,
      'POST',
      '/api/admin/settings/summary-template',
      { markdown: updatedTemplate },
      adminCookie,
    );
    assert.equal(savedTemplate.status, 200);
    assert.equal(adminStore.getSummaryTemplate(), updatedTemplate);
    assert.equal(
      (
        await request(
          app,
          'POST',
          '/api/admin/settings/summary-template',
          { markdown: '## Next steps\\nUnstructured' },
          adminCookie,
        )
      ).status,
      400,
    );
    const templateAudit = adminStore
      .listAudit()
      .find(
        (event) =>
          event.action === 'settings.summary-template.update' && event.outcome === 'success',
      );
    assert.equal(templateAudit.summary, 'Session summary format updated');
    assert.doesNotMatch(JSON.stringify(templateAudit), /Optional notes|Use a short note/);
    assert.equal(
      (await request(app, 'GET', '/api/admin/session', undefined, adminCookie)).status,
      200,
    );
    const auditPage = await request(
      app,
      'GET',
      '/api/admin/audit?limit=10',
      undefined,
      adminCookie,
    );
    assert.equal(auditPage.status, 200);
    assert.ok(auditPage.body.events.length <= 10);
    assert.ok(auditPage.body.events.some((event) => event.action === 'admin.login'));
    assert.equal(
      (await request(app, 'GET', '/api/admin/analytics?days=366', undefined, adminCookie)).status,
      400,
    );
    const analytics = await request(
      app,
      'GET',
      '/api/admin/analytics?days=7',
      undefined,
      adminCookie,
    );
    assert.equal(analytics.status, 200);
    assert.ok(Object.hasOwn(analytics.body.metrics, 'providerFailures'));
    assert.equal(
      (
        await request(
          app,
          'GET',
          '/api/admin/analytics?from=2025-01-01&to=2025-12-31',
          undefined,
          adminCookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          app,
          'GET',
          '/api/admin/analytics?from=2025-01-01&to=2026-01-01',
          undefined,
          adminCookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          app,
          'GET',
          '/api/admin/analytics?from=2025-02-30&to=2025-03-01',
          undefined,
          adminCookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (await request(app, 'GET', '/api/admin/audit?limit=101', undefined, adminCookie)).status,
      400,
    );
    assert.equal(
      (await request(app, 'GET', '/api/admin/analytics?days=7', undefined, studentCookie)).status,
      401,
    );
    assert.equal((await request(app, 'POST', '/api/admin/logout', {}, adminCookie)).status, 200);
    assert.equal(
      (await request(app, 'GET', '/api/admin/session', undefined, adminCookie)).status,
      401,
    );
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app, 'POST', '/api/admin/login', {
        email: 'unknown@example.test',
        password: 'invalid',
        code: '000000',
      });
    }
    assert.equal(
      (
        await request(app, 'POST', '/api/admin/login', {
          email: 'unknown@example.test',
          password: 'invalid',
          code: '000000',
        })
      ).status,
      429,
    );
    const audit = await request(app, 'GET', '/api/admin/audit', undefined, studentCookie);
    assert.equal(audit.status, 401);
    assert.ok(adminStore.listAudit().some((event) => event.action === 'admin.login.denied'));
  } finally {
    adminStore.close();
    accounts.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('owner can search accounts, suspend, reactivate, update quota, and resend only pending approval', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-admin-accounts-'));
  const filename = join(directory, 'accounts.sqlite');
  const accounts = createAccounts(filename);
  const adminStore = createAdminStore(filename, { encryptionKey: 'ef'.repeat(32) });
  const secret = createTotpSecret();
  const owner = adminStore.provisionOwner({
    email: 'owner@example.test',
    password: 'a-very-strong-owner-passphrase',
    totpSecret: secret,
    setupToken: 'long-recovery-token-for-administration-workflows',
  });
  const student = accounts.register({
    email: 'juan@example.test',
    parentEmail: 'parent@example.test',
    grade: '8',
    password: 'a-strong-student-passphrase',
  });
  let deliveredTo;
  const app = createApp({
    accounts,
    adminStore,
    sendApprovalEmail: async ({ to }) => {
      deliveredTo = to;
    },
  });
  try {
    const login = await request(app, 'POST', '/api/admin/login', {
      email: owner.email,
      password: 'a-very-strong-owner-passphrase',
      code: generateTotpCode(secret),
    });
    const cookie = /tutor_admin_session=[a-f0-9]{64}/.exec(login.headers)[0];
    const matches = await request(
      app,
      'GET',
      '/api/admin/students?q=juan%40example.test',
      undefined,
      cookie,
    );
    assert.equal(matches.status, 200);
    assert.equal(matches.body.students[0].email, 'juan@example.test');
    assert.equal(Object.hasOwn(matches.body.students[0], 'parent_email'), false);
    assert.equal(typeof matches.body.students[0].registeredAt, 'number');
    assert.equal(matches.body.students[0].lastActiveAt, null);
    assert.equal(matches.body.students[0].effectiveDailyLimit, 10);

    const sent = await request(
      app,
      'POST',
      `/api/admin/students/${student.id}/approval/resend`,
      {},
      cookie,
    );
    assert.equal(sent.status, 200);
    assert.equal(deliveredTo, 'parent@example.test');
    assert.equal(
      accounts.authenticate(student.email, 'a-strong-student-passphrase').approved,
      false,
    );

    const sessionToken = accounts.createSession(student.id);
    assert.equal(
      (await request(app, 'POST', `/api/admin/students/${student.id}/suspend`, {}, cookie)).status,
      200,
    );
    assert.equal(accounts.getSession(sessionToken), null);
    assert.equal(accounts.authenticate(student.email, 'a-strong-student-passphrase'), null);
    assert.equal(
      (await request(app, 'POST', `/api/admin/students/${student.id}/quota`, { limit: 20 }, cookie))
        .body.student.effectiveDailyLimit,
      20,
    );
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/admin/students/${student.id}/quota`,
          { limit: 1001 },
          cookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (await request(app, 'POST', '/api/admin/settings/daily-limit', { limit: 15 }, cookie)).body
        .dailyQuestionLimit,
      15,
    );

    await request(app, 'POST', `/api/admin/students/${student.id}/reactivate`, {}, cookie);
    assert.ok(accounts.createSession(student.id));
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/admin/students/${student.id}/quota`,
          { limit: null },
          cookie,
        )
      ).body.student.effectiveDailyLimit,
      15,
    );
    const approvalToken = await new Promise(async (resolve) => {
      await accounts.sendApproval(student.id, async ({ token }) => resolve(token));
    });
    accounts.approve(approvalToken);
    assert.equal(
      (await request(app, 'POST', `/api/admin/students/${student.id}/approval/resend`, {}, cookie))
        .status,
      409,
    );
    const audit = adminStore.listAudit({ limit: 20 });
    assert.ok(audit.some((event) => event.action === 'student.suspend'));
    assert.ok(audit.some((event) => event.action === 'student.quota.update'));
    assert.ok(
      audit.every((event) => !/a-strong-student-passphrase|conversation text/i.test(event.summary)),
    );
  } finally {
    adminStore.close();
    accounts.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('suspension during a provider request prevents the answer from being stored or charged', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-admin-race-'));
  const filename = join(directory, 'accounts.sqlite');
  const accounts = createAccounts(filename);
  const adminStore = createAdminStore(filename, { encryptionKey: 'ef'.repeat(32) });
  const conversations = createConversations(filename);
  const usage = createUsage({
    filename,
    limitFor: (studentId) => adminStore.getEffectiveLimit(studentId),
    windowFor: (now) => ({
      start: now - (now % 86400000),
      resetAt: now - (now % 86400000) + 86400000,
    }),
  });
  const secret = createTotpSecret();
  const owner = adminStore.provisionOwner({
    email: 'owner@example.test',
    password: 'a-very-strong-owner-passphrase',
    totpSecret: secret,
    setupToken: 'long-recovery-token-for-suspension-race-test',
  });
  const student = accounts.register({
    email: 'student@example.test',
    parentEmail: 'parent@example.test',
    grade: '6',
    password: 'a-strong-student-passphrase',
  });
  let approval;
  await accounts.sendApproval(student.id, async ({ token }) => {
    approval = token;
  });
  accounts.approve(approval);
  const conversation = conversations.create(student.id, 'maths', 'Fractions');
  let providerStarted;
  const providerReady = new Promise((resolve) => {
    providerStarted = resolve;
  });
  let finishProvider;
  const providerResult = new Promise((resolve) => {
    finishProvider = resolve;
  });
  const app = createApp({
    accounts,
    adminStore,
    conversations,
    usage,
    sendApprovalEmail: async () => {},
    parentConnection: { getForStudent: async () => ({ connected: true }) },
    answerQuestion: async () => {
      providerStarted();
      return providerResult;
    },
  });
  try {
    const adminLogin = await request(app, 'POST', '/api/admin/login', {
      email: owner.email,
      password: 'a-very-strong-owner-passphrase',
      code: generateTotpCode(secret),
    });
    const adminCookie = /tutor_admin_session=[a-f0-9]{64}/.exec(adminLogin.headers)[0];
    const studentCookie = `tutor_session=${accounts.createSession(student.id)}`;
    const pendingTutorRequest = request(
      app,
      'POST',
      `/api/tutor/conversations/${conversation.id}/messages`,
      { question: 'How do I add these fractions?' },
      studentCookie,
    );
    await providerReady;
    await request(app, 'POST', `/api/admin/students/${student.id}/suspend`, {}, adminCookie);
    finishProvider('A helpful explanation');
    assert.equal((await pendingTutorRequest).status, 403);
    assert.deepEqual(conversations.get(student.id, conversation.id).messages, []);
    assert.equal(usage.status(student.id).remaining, 10);
  } finally {
    usage.close();
    conversations.close();
    adminStore.close();
    accounts.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
