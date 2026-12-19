import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { Duplex } from 'node:stream';
import { test } from 'node:test';
import { parseEnv } from 'node:util';
import { createAccounts } from '../src/accounts.js';
import { createApp } from '../src/app.js';
import { configureApp } from '../src/bootstrap.js';
import { createApprovalMailer } from '../src/approval-email.js';
import { createConversations } from '../src/conversations.js';
import { createUsage } from '../src/usage.js';
import { createResendDelivery } from '../src/resend.js';
import { createParentConnection } from '../src/parent-connection.js';
import { createParentAccess } from '../src/parent-access.js';
import { createOpenAICompletion } from '../src/openai-api.js';
import { createTutor } from '../src/tutor.js';
import { createLearningRecords } from '../src/learning-records.js';
import { createLearningAssistant } from '../src/learning-assistant.js';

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
  const status = Number(headers.split(' ')[1]);
  return {
    status,
    headers,
    body: /content-type: application\/json/i.test(headers) ? JSON.parse(payload) : payload,
  };
}

test('example configuration enables accounts with a simulated email provider', async () => {
  const env = parseEnv(readFileSync('.env.example', 'utf8'));
  env.PARENT_KEY_ENCRYPTION_KEY = 'ab'.repeat(32);
  let delivery;
  let schedulerStarted = false;
  let schedulerStopped = false;
  const configured = configureApp({
    env,
    databasePath: ':memory:',
    request: async (_url, options) => {
      delivery = JSON.parse(options.body);
      return { ok: true };
    },
    schedulerOptions: {
      setIntervalFn: () => {
        schedulerStarted = true;
        return 9;
      },
      clearIntervalFn: (handle) => {
        schedulerStopped = handle === 9;
      },
    },
  });
  assert.equal(schedulerStarted, true);
  try {
    const result = await request(configured.app, 'POST', '/api/auth/register', {
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-strong-passphrase',
    });
    assert.equal(result.status, 201);
    assert.equal(result.body.approvalEmailSent, true);
    assert.deepEqual(delivery.to, ['parent@example.test']);
    assert.match(delivery.text, /http:\/\/localhost:3000\/approve\?token=/);
  } finally {
    configured.close();
    assert.equal(schedulerStopped, true);
  }
});

test('parent connection links are emailed, connect a key without exposing it, and revoke access', async () => {
  const accounts = createAccounts();
  const parentConnection = createParentConnection({ encryptionKey: 'ab'.repeat(32) });
  let connectionEmail;
  const app = createApp({
    accounts,
    parentConnection,
    sendApprovalEmail: async () => {},
    sendParentConnectionEmail: async (value) => {
      connectionEmail = value;
    },
  });
  try {
    const student = accounts.register({
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-strong-passphrase',
    });
    let approval;
    await accounts.sendApproval(student.id, async ({ token }) => {
      approval = token;
    });
    accounts.approve(approval);
    const cookie = `tutor_session=${accounts.createSession(student.id)}`;
    assert.equal(
      (await request(app, 'POST', '/api/auth/parent-connection/request', {}, cookie)).status,
      200,
    );
    assert.equal(connectionEmail.to, 'parent@example.test');
    const apiKey = 'sk-parent-secret-api-key-1234567890';
    assert.equal(
      (
        await request(app, 'POST', '/api/auth/parent-connection/connect', {
          token: connectionEmail.token,
          apiKey,
        })
      ).status,
      200,
    );
    assert.deepEqual(
      (await request(app, 'GET', '/api/auth/session', undefined, cookie)).body.student,
      { id: student.id, email: 'student@example.test', grade: '6', approved: true },
    );
    assert.equal(parentConnection.getForStudent(student.id).apiKey, apiKey);
    await request(app, 'POST', '/api/auth/parent-connection/request', {}, cookie);
    assert.equal(
      (
        await request(app, 'POST', '/api/auth/parent-connection/disconnect', {
          token: connectionEmail.token,
        })
      ).status,
      200,
    );
    assert.equal(parentConnection.getForStudent(student.id), null);
  } finally {
    parentConnection.close();
    accounts.close();
  }
});

test('incomplete email configuration fails closed', () => {
  assert.throws(
    () => configureApp({ env: { RESEND_API_KEY: 'fake' }, databasePath: ':memory:' }),
    /Set RESEND_API_KEY/,
  );
});

test('registration, sign-in and parent approval work through the HTTP routes', async () => {
  const accounts = createAccounts();
  let email;
  const app = createApp({
    accounts,
    sendApprovalEmail: async (message) => {
      email = message;
    },
  });
  try {
    const approvalPage = await request(app, 'GET', '/approve?token=example');
    assert.equal(approvalPage.status, 200);
    assert.match(approvalPage.body, /Confirm approval/);
    assert.match(approvalPage.headers, /referrer-policy: no-referrer/i);
    const signup = await request(app, 'POST', '/api/auth/register', {
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-strong-passphrase',
    });
    assert.equal(signup.status, 201);
    assert.equal(signup.body.approvalEmailSent, true);
    const login = await request(app, 'POST', '/api/auth/login', {
      email: 'student@example.test',
      password: 'a-strong-passphrase',
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.student.approved, false);
    const cookie = /tutor_session=[a-f0-9]{64}/.exec(login.headers)[0];
    const approval = await request(app, 'POST', '/api/auth/approval/confirm', {
      token: email.token,
    });
    assert.equal(approval.body.approved, true);
    const session = await request(app, 'GET', '/api/auth/session', undefined, cookie);
    assert.equal(session.body.student.approved, true);
    const replay = await request(app, 'POST', '/api/auth/approval/confirm', { token: email.token });
    assert.equal(replay.status, 400);
    await request(app, 'POST', '/api/auth/logout', {}, cookie);
    assert.equal((await request(app, 'GET', '/api/auth/session', undefined, cookie)).status, 401);
  } finally {
    accounts.close();
  }
});

test('tutoring requires approval and keeps conversations private', async () => {
  const accounts = createAccounts();
  const conversations = createConversations();
  const usage = createUsage({
    limit: 2,
    windowFor: (now) => ({
      start: now - (now % 86400000),
      resetAt: now - (now % 86400000) + 86400000,
    }),
  });
  let prompt;
  let providerCalls = 0;
  let failNext = false;
  let connectionUnavailable = false;
  const connectedStudents = new Set();
  const app = createApp({
    accounts,
    conversations,
    usage,
    parentConnection: {
      getForStudent: async (studentId) => {
        if (connectionUnavailable) throw new Error('provider details');
        return connectedStudents.has(studentId) ? { id: `parent-${studentId}` } : null;
      },
    },
    sendApprovalEmail: async () => {},
    answerQuestion: async (value) => {
      providerCalls += 1;
      prompt = value;
      if (failNext) throw new Error('provider failed');
      return 'What do you think half means?';
    },
  });
  try {
    const details = {
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-strong-passphrase',
    };
    const first = accounts.register({ ...details, email: 'one@example.test' });
    const second = accounts.register({ ...details, email: 'two@example.test' });
    const firstCookie = `tutor_session=${accounts.createSession(first.id)}`;
    const secondCookie = `tutor_session=${accounts.createSession(second.id)}`;
    assert.equal((await request(app, 'GET', '/api/tutor/conversations')).status, 401);
    assert.equal(
      (await request(app, 'GET', '/api/tutor/conversations', undefined, firstCookie)).status,
      403,
    );
    let approval;
    await accounts.sendApproval(first.id, async ({ token }) => {
      approval = token;
    });
    accounts.approve(approval);
    await accounts.sendApproval(second.id, async ({ token }) => {
      approval = token;
    });
    accounts.approve(approval);
    assert.equal(
      (await request(app, 'GET', '/api/tutor/conversations', undefined, firstCookie)).status,
      403,
    );
    connectedStudents.add(first.id);
    connectedStudents.add(second.id);
    const created = await request(
      app,
      'POST',
      '/api/tutor/conversations',
      { subject: 'maths', topic: 'Fractions' },
      firstCookie,
    );
    assert.equal(created.status, 201);
    const id = created.body.conversation.id;
    const crisisConversation = conversations.create(first.id, 'english', 'Writing');
    assert.equal(
      (await request(app, 'GET', `/api/tutor/conversations/${id}`, undefined, secondCookie)).status,
      404,
    );
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/tutor/conversations/${id}/messages`,
          { question: 'What is half?' },
          secondCookie,
        )
      ).status,
      404,
    );
    const callsBeforeCrisis = providerCalls;
    connectionUnavailable = true;
    const crisis = await request(
      app,
      'POST',
      `/api/tutor/conversations/${crisisConversation.id}/messages`,
      { question: 'I might hurt myself tonight.' },
      firstCookie,
    );
    assert.equal(crisis.status, 200);
    assert.equal(crisis.body.safetyResponse, true);
    assert.match(crisis.body.answer, /trusted adult/i);
    assert.equal(providerCalls, callsBeforeCrisis);
    assert.equal(crisis.body.remaining, 2);
    connectionUnavailable = false;
    failNext = true;
    const failed = await request(
      app,
      'POST',
      `/api/tutor/conversations/${id}/messages`,
      { question: 'Help' },
      firstCookie,
    );
    assert.equal(failed.status, 503);
    assert.match(failed.body.error, /temporarily unavailable/i);
    assert.equal(
      (await request(app, 'GET', '/api/tutor/usage', undefined, firstCookie)).body.remaining,
      2,
    );
    failNext = false;
    const reply = await request(
      app,
      'POST',
      `/api/tutor/conversations/${id}/messages`,
      { question: 'What is half?' },
      firstCookie,
    );
    assert.equal(reply.status, 200);
    assert.equal(prompt.grade, '6');
    assert.equal(prompt.subject, 'maths');
    assert.equal(prompt.topic, 'Fractions');
    assert.equal(prompt.question, 'What is half?');
    assert.equal(prompt.connection.id, `parent-${first.id}`);
    const continuation = await request(
      app,
      'POST',
      `/api/tutor/conversations/${id}/messages`,
      { question: 'Can you give me a hint?' },
      firstCookie,
    );
    assert.equal(continuation.status, 200);
    assert.equal(prompt.history.length, 2);
    const limited = await request(
      app,
      'POST',
      `/api/tutor/conversations/${id}/messages`,
      { question: 'Another question' },
      firstCookie,
    );
    assert.equal(limited.status, 429);
    assert.equal(
      (await request(app, 'GET', '/api/tutor/usage', undefined, firstCookie)).body.remaining,
      0,
    );
    const history = await request(
      app,
      'GET',
      `/api/tutor/conversations/${id}`,
      undefined,
      firstCookie,
    );
    assert.deepEqual(
      history.body.conversation.messages.map((message) => message.role),
      ['student', 'tutor', 'student', 'tutor'],
    );
    connectedStudents.delete(first.id);
    assert.equal(
      (await request(app, 'GET', '/api/tutor/conversations', undefined, firstCookie)).status,
      403,
    );
    connectionUnavailable = true;
    const unavailable = await request(
      app,
      'GET',
      '/api/tutor/conversations',
      undefined,
      secondCookie,
    );
    assert.equal(unavailable.status, 503);
    assert.doesNotMatch(JSON.stringify(unavailable.body), /provider details/);
  } finally {
    accounts.close();
    conversations.close();
    usage.close();
  }
});

test('approved student password recovery sends the parent a one-time link and revokes sessions', async () => {
  const accounts = createAccounts();
  let resetEmail;
  let now = Date.now();
  let failDelivery = false;
  let deliveryAttempts = 0;
  const notices = [];
  const app = createApp({
    accounts,
    sendApprovalEmail: async () => {},
    sendPasswordResetEmail: async (email) => {
      deliveryAttempts += 1;
      if (failDelivery) throw new Error('mail service unavailable');
      resetEmail = email;
    },
    sendPasswordChangedEmail: async (email) => notices.push(email.to),
    now: () => now,
  });
  try {
    const student = accounts.register({
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'an-original-password',
    });
    const pending = accounts.register({
      email: 'pending@example.test',
      parentEmail: 'pending-parent@example.test',
      grade: '5',
      password: 'another-original-password',
    });
    assert.ok(pending.id);
    let approvalToken;
    await accounts.sendApproval(student.id, async ({ token }) => {
      approvalToken = token;
    });
    accounts.approve(approvalToken);
    const oldSession = accounts.createSession(student.id);
    const requested = await request(app, 'POST', '/api/auth/recovery/request', {
      email: student.email,
    });
    const unknown = await request(app, 'POST', '/api/auth/recovery/request', {
      email: 'unknown@example.test',
    });
    const unapproved = await request(app, 'POST', '/api/auth/recovery/request', {
      email: pending.email,
    });
    assert.equal(requested.status, 200);
    assert.deepEqual(requested.body, unknown.body);
    assert.deepEqual(requested.body, unapproved.body);
    assert.equal(resetEmail.to, 'parent@example.test');
    assert.match(resetEmail.token, /^[a-f0-9]{64}$/);

    now += 60 * 60 * 1000;
    const expired = await request(app, 'POST', '/api/auth/recovery/complete', {
      token: resetEmail.token,
      password: 'a-new-student-password',
    });
    assert.equal(expired.status, 400);
    assert.ok(accounts.authenticate(student.email, 'an-original-password'));

    const requestedAgain = await request(app, 'POST', '/api/auth/recovery/request', {
      email: student.email,
    });
    assert.deepEqual(requestedAgain.body, requested.body);

    const completed = await request(app, 'POST', '/api/auth/recovery/complete', {
      token: resetEmail.token,
      password: 'a-new-student-password',
    });
    assert.equal(completed.status, 200);
    const replayed = await request(app, 'POST', '/api/auth/recovery/complete', {
      token: resetEmail.token,
      password: 'a-third-student-password',
    });
    assert.equal(replayed.status, 400);
    assert.equal(accounts.getSession(oldSession), null);
    assert.equal(accounts.authenticate(student.email, 'an-original-password'), null);
    assert.ok(accounts.authenticate(student.email, 'a-new-student-password'));
    assert.deepEqual(notices.sort(), ['parent@example.test', 'student@example.test']);

    failDelivery = true;
    const deliveryFailure = await request(app, 'POST', '/api/auth/recovery/request', {
      email: student.email,
    });
    assert.deepEqual(deliveryFailure.body, requested.body);
    await request(app, 'POST', '/api/auth/recovery/request', { email: student.email });
    await request(app, 'POST', '/api/auth/recovery/request', { email: student.email });
    const fifth = await request(app, 'POST', '/api/auth/recovery/request', {
      email: student.email,
    });
    assert.deepEqual(fifth.body, requested.body);
    const throttled = await request(app, 'POST', '/api/auth/recovery/request', {
      email: student.email,
    });
    assert.deepEqual(throttled.body, requested.body);
    assert.equal(deliveryAttempts, 6);
  } finally {
    accounts.close();
  }
});

test('existing student sign-in and session survive the password recovery migration', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-recovery-migration-'));
  const filename = join(directory, 'accounts.sqlite');
  const beforeMigration = createAccounts(filename);
  const student = beforeMigration.register({
    email: 'existing@example.test',
    parentEmail: 'parent@example.test',
    grade: '7',
    password: 'existing-student-password',
  });
  const existingSession = beforeMigration.createSession(student.id);
  beforeMigration.close();
  const priorDatabase = new DatabaseSync(filename);
  priorDatabase.exec(
    'DROP TABLE reminder_occurrences; DROP TABLE study_reminder_preferences; DROP TABLE student_email_verifications; DROP TABLE study_plan_sessions; DROP TABLE study_plans; DROP TABLE session_summaries; DROP TABLE password_reset_tokens; DROP TABLE password_recovery_attempts; DROP TABLE parent_access_tokens; DROP TABLE parent_sessions; DROP TABLE parent_access_attempts; PRAGMA user_version = 3',
  );
  priorDatabase.close();

  const accounts = createAccounts(filename);
  const app = createApp({ accounts, sendApprovalEmail: async () => {} });
  try {
    const signedIn = await request(app, 'POST', '/api/auth/login', {
      email: student.email,
      password: 'existing-student-password',
    });
    assert.equal(signedIn.status, 200);
    const stillSignedIn = await request(
      app,
      'GET',
      '/api/auth/session',
      undefined,
      `tutor_session=${existingSession}`,
    );
    assert.equal(stillSignedIn.status, 200);
  } finally {
    accounts.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('password reset links serve the student recovery page', async () => {
  const accounts = createAccounts();
  const app = createApp({ accounts, sendApprovalEmail: async () => {} });
  try {
    const page = await request(app, 'GET', '/reset-password?token=reset-token');
    assert.equal(page.status, 200);
    assert.match(page.body, /id="password-recovery"/);
    assert.match(page.body, /id="password-reset"/);
    assert.match(page.body, /Reset your password/);
    const browserScript = await request(app, 'GET', '/app.js');
    assert.equal(browserScript.status, 200);
    assert.match(browserScript.body, /\/recovery\/request/);
    assert.match(browserScript.body, /\/recovery\/complete/);
    assert.match(browserScript.body, /This reset link is missing/);
  } finally {
    accounts.close();
  }
});

test('parent dashboard access uses generic one-time email links and scoped sessions', async () => {
  const accounts = createAccounts();
  const parentAccess = createParentAccess({
    isApprovedParentEmail: (email) => accounts.hasApprovedParentEmail(email),
  });
  let signInEmail;
  let signInDeliveries = 0;
  let now = Date.now();
  const app = createApp({
    accounts,
    parentAccess,
    sendApprovalEmail: async () => {},
    sendParentSignInEmail: async (email) => {
      signInDeliveries += 1;
      signInEmail = email;
    },
    now: () => now,
  });
  try {
    const first = accounts.register({
      email: 'first@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'first-student-password',
    });
    const second = accounts.register({
      email: 'second@example.test',
      parentEmail: 'parent@example.test',
      grade: '8',
      password: 'second-student-password',
    });
    for (const student of [first, second]) {
      let approvalToken;
      await accounts.sendApproval(student.id, async ({ token }) => {
        approvalToken = token;
      });
      accounts.approve(approvalToken);
    }

    const requested = await request(app, 'POST', '/api/auth/parent-login/request', {
      email: 'parent@example.test',
    });
    const unknown = await request(app, 'POST', '/api/auth/parent-login/request', {
      email: 'unknown@example.test',
    });
    assert.equal(requested.status, 200);
    assert.deepEqual(requested.body, unknown.body);
    assert.equal(signInEmail.to, 'parent@example.test');
    assert.match(signInEmail.token, /^[a-f0-9]{64}$/);

    const confirmed = await request(app, 'POST', '/api/auth/parent-login/confirm', {
      token: signInEmail.token,
    });
    assert.equal(confirmed.status, 200);
    assert.match(confirmed.headers, /set-cookie: tutor_parent_session=[a-f0-9]{64}/i);
    const parentCookie = /tutor_parent_session=[a-f0-9]{64}/.exec(confirmed.headers)[0];
    assert.deepEqual(
      (await request(app, 'GET', '/api/auth/parent-login/session', undefined, parentCookie)).body,
      { parent: { email: 'parent@example.test' } },
    );
    assert.equal(
      (
        await request(app, 'POST', '/api/auth/parent-login/confirm', {
          token: signInEmail.token,
        })
      ).status,
      400,
    );
    await request(app, 'POST', '/api/auth/parent-login/logout', {}, parentCookie);
    assert.equal(
      (await request(app, 'GET', '/api/auth/parent-login/session', undefined, parentCookie)).status,
      401,
    );

    await request(app, 'POST', '/api/auth/parent-login/request', { email: 'parent@example.test' });
    now += 15 * 60 * 1000;
    assert.equal(
      (
        await request(app, 'POST', '/api/auth/parent-login/confirm', {
          token: signInEmail.token,
        })
      ).status,
      400,
    );
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(app, 'POST', '/api/auth/parent-login/request', {
        email: 'parent@example.test',
      });
    }
    assert.equal(signInDeliveries, 5);
    const throttled = await request(app, 'POST', '/api/auth/parent-login/request', {
      email: 'parent@example.test',
    });
    assert.deepEqual(throttled.body, requested.body);
    assert.equal(signInDeliveries, 5);
  } finally {
    parentAccess.close();
    accounts.close();
  }
});

test('parent dashboard returns linked students activity without conversations or unrelated data', async () => {
  const accounts = createAccounts();
  const parentAccess = createParentAccess({
    isApprovedParentEmail: (email) => accounts.hasApprovedParentEmail(email),
  });
  const conversations = createConversations();
  const learningRecords = createLearningRecords({ accounts, conversations });
  let signInEmail;
  const app = createApp({
    accounts,
    parentAccess,
    conversations,
    learningRecords,
    sendApprovalEmail: async () => {},
    sendParentSignInEmail: async (email) => {
      signInEmail = email;
    },
  });
  try {
    const linked = [];
    for (const [email, parentEmail, grade] of [
      ['first@example.test', 'parent@example.test', '6'],
      ['second@example.test', 'parent@example.test', '8'],
      ['other@example.test', 'other-parent@example.test', '9'],
    ]) {
      const student = accounts.register({
        email,
        parentEmail,
        grade,
        password: 'a-long-student-password',
      });
      let approvalToken;
      await accounts.sendApproval(student.id, async ({ token }) => {
        approvalToken = token;
      });
      accounts.approve(approvalToken);
      linked.push(student);
    }
    const firstConversation = conversations.create(linked[0].id, 'maths', 'Fractions');
    conversations.appendExchange(
      linked[0].id,
      firstConversation.id,
      'Private student question',
      'Private tutor answer',
    );
    const savedSummary = `## What we studied\nFractions.\n\n## What the student understood\nEqual denominators.\n\n## Next steps\nTry another example.`;
    learningRecords.saveSummary(linked[0].id, firstConversation.id, savedSummary);
    const targetDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    learningRecords.savePlan(linked[0].id, {
      goal: 'Understand fractions',
      targetDate,
      sessions: [{ weekNumber: 1, title: 'Review examples', topic: 'Fractions' }],
    });
    conversations.create(linked[1].id, 'english', 'Reading');
    conversations.create(linked[2].id, 'maths', 'Arithmetic');

    assert.equal((await request(app, 'GET', '/api/parent/dashboard')).status, 401);
    await request(app, 'POST', '/api/auth/parent-login/request', { email: 'parent@example.test' });
    const login = await request(app, 'POST', '/api/auth/parent-login/confirm', {
      token: signInEmail.token,
    });
    const cookie = /tutor_parent_session=[a-f0-9]{64}/.exec(login.headers)[0];
    const dashboard = await request(app, 'GET', '/api/parent/dashboard', undefined, cookie);
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.body.students.length, 2);
    assert.deepEqual(dashboard.body.students.map((item) => item.student.email).sort(), [
      'first@example.test',
      'second@example.test',
    ]);
    assert.equal(dashboard.body.students[0].activity[0].subject, 'maths');
    assert.equal(dashboard.body.students[0].summaries[0].content, savedSummary);
    assert.equal(dashboard.body.students[0].studyPlan.goal, 'Understand fractions');
    assert.equal(dashboard.body.students[0].studyPlan.sessions[0].completed, false);
    assert.doesNotMatch(
      JSON.stringify(dashboard.body),
      /Private student question|Private tutor answer/,
    );
    assert.equal(
      (await request(app, 'GET', `/api/parent/students/${linked[2].id}`, undefined, cookie)).status,
      404,
    );
  } finally {
    conversations.close();
    learningRecords.close();
    parentAccess.close();
    accounts.close();
  }
});

test('parent dashboard page serves email sign-in and learning overview UI', async () => {
  const accounts = createAccounts();
  const parentAccess = createParentAccess({
    isApprovedParentEmail: (email) => accounts.hasApprovedParentEmail(email),
  });
  const conversations = createConversations();
  const app = createApp({
    accounts,
    parentAccess,
    conversations,
    sendApprovalEmail: async () => {},
  });
  try {
    const page = await request(app, 'GET', '/parent-dashboard');
    assert.equal(page.status, 200);
    assert.match(page.body, /id="parent-login"/);
    assert.match(page.body, /id="parent-students"/);
    const script = await request(app, 'GET', '/parent.js');
    assert.equal(script.status, 200);
    assert.match(script.body, /\/api\/parent\/dashboard/);
    assert.match(script.body, /renderSafeMarkdown/);
    assert.match(script.body, /toggle-reminders/);
    assert.equal((await request(app, 'GET', '/markdown.js')).status, 200);
  } finally {
    conversations.close();
    parentAccess.close();
    accounts.close();
  }
});

test('tutoring rejects unsupported, malformed, multiple, and oversized images before usage', async () => {
  const accounts = createAccounts();
  const conversations = createConversations();
  const usage = createUsage({
    limit: 3,
    windowFor: (now) => ({
      start: now - (now % 86400000),
      resetAt: now - (now % 86400000) + 86400000,
    }),
  });
  let providerCalls = 0;
  const app = createApp({
    accounts,
    conversations,
    usage,
    parentConnection: { getForStudent: async () => ({ apiKey: 'parent-key' }) },
    sendApprovalEmail: async () => {},
    answerQuestion: async () => {
      providerCalls += 1;
      return 'Try looking at the first step.';
    },
  });
  try {
    const student = accounts.register({
      email: 'image-student@example.test',
      parentEmail: 'image-parent@example.test',
      grade: '6',
      password: 'image-student-password',
    });
    let approvalToken;
    await accounts.sendApproval(student.id, async ({ token }) => {
      approvalToken = token;
    });
    accounts.approve(approvalToken);
    const cookie = `tutor_session=${accounts.createSession(student.id)}`;
    const conversation = conversations.create(student.id, 'maths', 'Fractions');
    const path = `/api/tutor/conversations/${conversation.id}/messages`;
    const unsupported = await request(
      app,
      'POST',
      path,
      {
        question: 'Help with this.',
        image: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
      },
      cookie,
    );
    const malformed = await request(
      app,
      'POST',
      path,
      {
        question: 'Help with this.',
        image: 'data:image/png;base64,SGVsbG8=',
      },
      cookie,
    );
    const multiple = await request(
      app,
      'POST',
      path,
      {
        question: 'Help with these.',
        images: ['data:image/png;base64,iVBORw0KGgo=', 'data:image/png;base64,iVBORw0KGgo='],
      },
      cookie,
    );
    const oversized = await request(
      app,
      'POST',
      path,
      {
        question: 'Help with this.',
        image: `data:image/png;base64,${Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64')}`,
      },
      cookie,
    );
    assert.equal(unsupported.status, 400);
    assert.equal(malformed.status, 400);
    assert.equal(multiple.status, 400);
    assert.equal(oversized.status, 413);
    assert.equal(providerCalls, 0);
    assert.equal(usage.status(student.id).remaining, 3);
  } finally {
    accounts.close();
    conversations.close();
    usage.close();
  }
});

test('a tutoring image reaches OpenAI for one turn and is not persisted', async () => {
  const accounts = createAccounts();
  const conversations = createConversations();
  const usage = createUsage({
    limit: 3,
    windowFor: (now) => ({
      start: now - (now % 86400000),
      resetAt: now - (now % 86400000) + 86400000,
    }),
  });
  let providerBody;
  const answerQuestion = createTutor({
    complete: createOpenAICompletion({
      model: 'test-vision-model',
      request: async (_url, options) => {
        providerBody = JSON.parse(options.body);
        return { ok: true, json: async () => ({ output_text: 'Look at the numerator first.' }) };
      },
    }),
  });
  const app = createApp({
    accounts,
    conversations,
    usage,
    parentConnection: {
      getForStudent: async () => ({ provider: 'openai-api', apiKey: 'parent-key' }),
    },
    sendApprovalEmail: async () => {},
    answerQuestion,
  });
  try {
    const student = accounts.register({
      email: 'vision-student@example.test',
      parentEmail: 'vision-parent@example.test',
      grade: '6',
      password: 'vision-student-password',
    });
    let approvalToken;
    await accounts.sendApproval(student.id, async ({ token }) => {
      approvalToken = token;
    });
    accounts.approve(approvalToken);
    const conversation = conversations.create(student.id, 'maths', 'Fractions');
    const image =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jcY8AAAAASUVORK5CYII=';
    const result = await request(
      app,
      'POST',
      `/api/tutor/conversations/${conversation.id}/messages`,
      { question: 'Can you read this fraction?', image },
      `tutor_session=${accounts.createSession(student.id)}`,
    );
    assert.equal(result.status, 200);
    const currentInput = providerBody.input.at(-1).content;
    assert.equal(currentInput[0].text, 'Can you read this fraction?');
    assert.deepEqual(currentInput[1], {
      type: 'input_image',
      image_url: image,
    });
    assert.equal(providerBody.store, false);
    const savedConversation = conversations.get(student.id, conversation.id);
    assert.match(savedConversation.messages[0].content, /photo attached/i);
    assert.doesNotMatch(savedConversation.messages[0].content, /iVBORw0KGgo/);
    assert.equal(usage.status(student.id).remaining, 2);
  } finally {
    accounts.close();
    conversations.close();
    usage.close();
  }
});

test('student tutoring page offers a single photo attachment with removal guidance', async () => {
  const accounts = createAccounts();
  const app = createApp({ accounts, sendApprovalEmail: async () => {} });
  try {
    const page = await request(app, 'GET', '/');
    assert.equal(page.status, 200);
    assert.match(page.body, /id="question-image"/);
    assert.match(page.body, /JPEG, PNG, or WebP/);
    assert.match(
      page.body.replace(/\s+/g, ' '),
      /Photos are processed for this question and not saved/,
    );
    assert.match(page.body, /Remove photo/);
    assert.match(page.body, /study-plan-form/);
    assert.match(page.body, /Finish session and save summary/);
    assert.match(page.body, /reminder-form/);
    const script = await request(app, 'GET', '/app.js');
    assert.match(script.body, /question-image/);
    assert.match(script.body, /clearImageSelection/);
    assert.match(script.body, /renderStudyPlan/);
    assert.match(script.body, /save-study-plan/);
    assert.match(script.body, /email-verification/);
  } finally {
    accounts.close();
  }
});

test('student can finish a session once and retry summary generation without saving invalid output', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-summary-'));
  const filename = join(directory, 'accounts.sqlite');
  const accounts = createAccounts(filename);
  const conversations = createConversations(filename);
  const learningRecords = createLearningRecords({ filename, accounts, conversations });
  const usage = createUsage({
    filename,
    limit: 3,
    windowFor: (now) => ({
      start: now - (now % 86400000),
      resetAt: now - (now % 86400000) + 86400000,
    }),
  });
  let summaryAttempts = 0;
  let summaryRequest;
  const validSummary = `## What we studied\nFractions.\n\n## What the student understood\nThey identified equal denominators.\n\n## Next steps\nTry another example.`;
  const learningAssistant = createLearningAssistant({
    complete: async (value) => {
      summaryAttempts += 1;
      summaryRequest = value;
      return summaryAttempts === 1 ? 'An incomplete summary.' : validSummary;
    },
  });
  const app = createApp({
    accounts,
    conversations,
    learningRecords,
    usage,
    answerQuestion: async () => 'What do you think?',
    parentConnection: {
      getForStudent: async () => ({ provider: 'openai-api', apiKey: 'parent-key' }),
    },
    generateSummary: learningAssistant.generateSummary,
    sendApprovalEmail: async () => {},
  });
  try {
    const student = accounts.register({
      email: 'summary-student@example.test',
      parentEmail: 'summary-parent@example.test',
      grade: '6',
      password: 'summary-student-password',
    });
    let approvalToken;
    await accounts.sendApproval(student.id, async ({ token }) => {
      approvalToken = token;
    });
    accounts.approve(approvalToken);
    const cookie = `tutor_session=${accounts.createSession(student.id)}`;
    const conversation = conversations.create(student.id, 'maths', 'Fractions');
    conversations.appendExchange(
      student.id,
      conversation.id,
      'What is one quarter?',
      'One of four equal parts.',
    );
    const finishPath = `/api/tutor/conversations/${conversation.id}/finish`;
    const rejected = await request(app, 'POST', finishPath, {}, cookie);
    assert.equal(rejected.status, 503);
    assert.equal(learningRecords.getSummaryForStudent(student.id, conversation.id), null);

    const finished = await request(app, 'POST', finishPath, {}, cookie);
    assert.equal(finished.status, 201);
    assert.equal(finished.body.summary.content, validSummary);
    assert.match(summaryRequest.instruction, /tell a trusted adult/);
    assert.equal(summaryRequest.messages.length, 3);
    assert.match(summaryRequest.messages.at(-1).content, /What we studied/);
    assert.equal(summaryRequest.context.grade, '6');
    const repeated = await request(app, 'POST', finishPath, {}, cookie);
    assert.equal(repeated.status, 200);
    assert.equal(summaryAttempts, 2);
    assert.equal(
      (
        await request(
          app,
          'GET',
          `/api/tutor/conversations/${conversation.id}/summary`,
          undefined,
          cookie,
        )
      ).body.summary.content,
      validSummary,
    );
    assert.equal(usage.status(student.id).remaining, 3);
  } finally {
    accounts.close();
    conversations.close();
    learningRecords.close();
    usage.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('students own editable weekly study plans and can mark suggested sessions complete', async () => {
  const accounts = createAccounts();
  const conversations = createConversations();
  const learningRecords = createLearningRecords({ accounts, conversations });
  const usage = createUsage({
    limit: 3,
    windowFor: (now) => ({ start: now - 1000, resetAt: now + 86400000 }),
  });
  let suggestionInput;
  const app = createApp({
    accounts,
    conversations,
    learningRecords,
    parentConnection: { getForStudent: async () => ({ apiKey: 'parent-key' }) },
    suggestStudyPlan: async (input) => {
      suggestionInput = input;
      return JSON.stringify({
        sessions: [{ weekNumber: 1, title: 'Review examples', topic: 'Fractions' }],
      });
    },
    answerQuestion: async () => 'Try this hint.',
    usage,
    sendApprovalEmail: async () => {},
  });
  try {
    const student = accounts.register({
      email: 'plan-student@example.test',
      parentEmail: 'plan-parent@example.test',
      grade: '6',
      password: 'plan-student-password',
    });
    const other = accounts.register({
      email: 'plan-other@example.test',
      parentEmail: 'other-parent@example.test',
      grade: '7',
      password: 'plan-other-password',
    });
    for (const account of [student, other]) {
      let token;
      await accounts.sendApproval(account.id, async ({ token: value }) => {
        token = value;
      });
      accounts.approve(token);
    }
    const cookie = `tutor_session=${accounts.createSession(student.id)}`;
    const otherCookie = `tutor_session=${accounts.createSession(other.id)}`;
    const date = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    assert.equal(
      (await request(app, 'GET', '/api/tutor/plans', undefined, cookie)).body.plan,
      null,
    );
    assert.equal(
      (await request(app, 'POST', '/api/tutor/plans', { goal: '', targetDate: date }, cookie))
        .status,
      400,
    );
    const created = await request(
      app,
      'POST',
      '/api/tutor/plans',
      { goal: 'Understand fractions', targetDate: date, subject: 'maths' },
      cookie,
    );
    assert.equal(created.status, 201);
    assert.equal(created.body.plan.goal, 'Understand fractions');
    assert.equal(suggestionInput.grade, '6');
    const session = created.body.plan.sessions[0];
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/tutor/plans/sessions/${session.id}/completion`,
          { completed: true },
          cookie,
        )
      ).body.plan.sessions[0].completed,
      true,
    );
    const updated = await request(
      app,
      'PATCH',
      '/api/tutor/plans',
      {
        goal: 'Master fraction operations',
        targetDate: date,
        sessions: [
          {
            ...session,
            title: 'Compare fractions',
            topic: 'Equivalent fractions',
            completed: true,
          },
        ],
      },
      cookie,
    );
    assert.equal(updated.body.plan.goal, 'Master fraction operations');
    assert.equal(updated.body.plan.sessions[0].completed, true);
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/tutor/plans/sessions/${session.id}/completion`,
          { completed: false },
          otherCookie,
        )
      ).status,
      404,
    );
  } finally {
    learningRecords.close();
    usage.close();
    conversations.close();
    accounts.close();
  }
});

test('student reminder preferences require valid days and parents can pause only linked reminders', async () => {
  const accounts = createAccounts();
  const conversations = createConversations();
  const learningRecords = createLearningRecords({ accounts, conversations });
  const usage = createUsage({
    limit: 3,
    windowFor: (current) => ({ start: current - 1000, resetAt: current + 86400000 }),
  });
  const parentAccess = createParentAccess({
    isApprovedParentEmail: accounts.hasApprovedParentEmail,
  });
  let verificationEmail;
  let parentEmail;
  let now = Date.now();
  const app = createApp({
    accounts,
    conversations,
    learningRecords,
    parentAccess,
    usage,
    answerQuestion: async () => 'A hint.',
    now: () => now,
    sendApprovalEmail: async () => {},
    sendStudentEmailVerificationEmail: async (email) => {
      verificationEmail = email;
    },
    sendParentSignInEmail: async (email) => {
      parentEmail = email;
    },
  });
  try {
    const student = accounts.register({
      email: 'reminder-student@example.test',
      parentEmail: 'reminder-parent@example.test',
      grade: '6',
      password: 'reminder-student-password',
    });
    let approvalToken;
    await accounts.sendApproval(student.id, async ({ token }) => {
      approvalToken = token;
    });
    accounts.approve(approvalToken);
    const studentCookie = `tutor_session=${accounts.createSession(student.id)}`;
    const requested = await request(
      app,
      'POST',
      '/api/auth/email-verification/request',
      {},
      studentCookie,
    );
    assert.equal(requested.status, 200);
    assert.equal(verificationEmail.to, student.email);
    assert.equal(
      (
        await request(app, 'POST', '/api/auth/email-verification/confirm', {
          token: verificationEmail.token,
        })
      ).body.verified,
      true,
    );
    assert.equal(
      (
        await request(app, 'POST', '/api/auth/email-verification/confirm', {
          token: verificationEmail.token,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          app,
          'POST',
          '/api/tutor/reminders',
          { days: [], localTime: '17:00' },
          studentCookie,
        )
      ).status,
      400,
    );
    const preferences = await request(
      app,
      'POST',
      '/api/tutor/reminders',
      { days: [1, 3, 5], localTime: '17:30' },
      studentCookie,
    );
    assert.deepEqual(preferences.body.preferences.days, [1, 3, 5]);
    assert.equal(preferences.body.preferences.studentEmailVerified, true);

    await request(app, 'POST', '/api/auth/parent-login/request', {
      email: 'reminder-parent@example.test',
    });
    const login = await request(app, 'POST', '/api/auth/parent-login/confirm', {
      token: parentEmail.token,
    });
    const parentCookie = /tutor_parent_session=[a-f0-9]{64}/.exec(login.headers)[0];
    const paused = await request(
      app,
      'POST',
      `/api/parent/students/${student.id}/reminders`,
      { paused: true },
      parentCookie,
    );
    assert.equal(paused.status, 200);
    assert.equal(paused.body.preferences.paused, true);
    assert.equal(
      (await request(app, 'GET', '/api/tutor/reminders', undefined, studentCookie)).body.preferences
        .paused,
      true,
    );
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/parent/students/${student.id}/reminders`,
          { paused: false },
          parentCookie,
        )
      ).body.preferences.paused,
      false,
    );
    const unrelated = accounts.register({
      email: 'unrelated-student@example.test',
      parentEmail: 'unrelated-parent@example.test',
      grade: '6',
      password: 'unrelated-student-password',
    });
    assert.equal(
      (
        await request(
          app,
          'POST',
          `/api/parent/students/${unrelated.id}/reminders`,
          { paused: true },
          parentCookie,
        )
      ).status,
      404,
    );

    now += 2 * 60 * 60 * 1000;
    assert.equal(
      (
        await request(app, 'POST', '/api/auth/email-verification/confirm', {
          token: 'a'.repeat(64),
        })
      ).status,
      400,
    );
  } finally {
    parentAccess.close();
    learningRecords.close();
    conversations.close();
    usage.close();
    accounts.close();
  }
});

test('registration generates a usable approval link through a simulated Resend delivery', async () => {
  const accounts = createAccounts();
  let delivered;
  const deliver = createResendDelivery({
    apiKey: 'test-key',
    from: 'tutor@example.test',
    request: async (_url, options) => {
      delivered = JSON.parse(options.body);
      return { ok: true };
    },
  });
  const sendApprovalEmail = createApprovalMailer({
    baseUrl: 'https://tutor.example.test',
    deliver,
  });
  const app = createApp({ accounts, sendApprovalEmail });
  try {
    const result = await request(app, 'POST', '/api/auth/register', {
      email: 'student@example.test',
      parentEmail: 'parent@example.test',
      grade: '6',
      password: 'a-strong-passphrase',
    });
    assert.equal(result.body.approvalEmailSent, true);
    assert.deepEqual(delivered.to, ['parent@example.test']);
    const token = /[?&]token=([a-f0-9]{64})/.exec(delivered.text)[1];
    const approval = await request(app, 'POST', '/api/auth/approval/confirm', { token });
    assert.equal(approval.body.approved, true);
  } finally {
    accounts.close();
  }
});

test('configured parent flow connects, uses, resumes, limits, and disconnects a parent API key', async () => {
  const emails = [];
  const providerRequests = [];
  const configured = configureApp({
    env: {
      APP_BASE_URL: 'https://tutor.example.test',
      RESEND_API_KEY: 'test-key',
      RESEND_FROM: 'Tutor <tutor@example.test>',
      PARENT_KEY_ENCRYPTION_KEY: 'ab'.repeat(32),
      DAILY_QUESTION_LIMIT: '2',
      OPENAI_MODEL: 'test-model',
    },
    databasePath: ':memory:',
    request: async (url, options) => {
      if (url === 'https://api.openai.com/v1/responses') {
        providerRequests.push({ url, ...options });
        return { ok: true, json: async () => ({ output_text: 'What have you tried?' }) };
      }
      emails.push(JSON.parse(options.body));
      return { ok: true };
    },
  });
  try {
    assert.equal(
      (
        await request(configured.app, 'POST', '/api/auth/register', {
          email: 'student@example.test',
          parentEmail: 'parent@example.test',
          grade: '6',
          password: 'a-strong-passphrase',
        })
      ).status,
      201,
    );
    const approvalToken = /token=([a-f0-9]{64})/.exec(emails[0].text)[1];
    assert.equal(
      (
        await request(configured.app, 'POST', '/api/auth/approval/confirm', {
          token: approvalToken,
        })
      ).status,
      200,
    );
    const login = await request(configured.app, 'POST', '/api/auth/login', {
      email: 'student@example.test',
      password: 'a-strong-passphrase',
    });
    const cookie = /tutor_session=([a-f0-9]{64})/.exec(login.headers)[0];
    assert.equal(
      (await request(configured.app, 'GET', '/api/tutor/conversations', undefined, cookie)).status,
      403,
    );
    assert.equal(
      (await request(configured.app, 'POST', '/api/auth/parent-connection/request', {}, cookie))
        .status,
      200,
    );
    const parentToken = /token=([a-f0-9]{64})/.exec(emails[1].text)[1];
    const parentKey = 'sk-parent-secret-api-key-1234567890';
    assert.equal(
      (
        await request(configured.app, 'POST', '/api/auth/parent-connection/connect', {
          token: parentToken,
          apiKey: parentKey,
        })
      ).status,
      200,
    );
    const session = await request(configured.app, 'GET', '/api/auth/session', undefined, cookie);
    assert.equal(JSON.stringify(session.body).includes(parentKey), false);
    const created = await request(
      configured.app,
      'POST',
      '/api/tutor/conversations',
      {
        subject: 'maths',
        topic: 'Fractions',
      },
      cookie,
    );
    const conversationId = created.body.conversation.id;
    assert.equal(
      (
        await request(
          configured.app,
          'POST',
          `/api/tutor/conversations/${conversationId}/messages`,
          {
            question: 'How do fractions work?',
          },
          cookie,
        )
      ).body.answer,
      'What have you tried?',
    );
    await request(
      configured.app,
      'POST',
      `/api/tutor/conversations/${conversationId}/messages`,
      {
        question: 'Can I have another hint?',
      },
      cookie,
    );
    assert.equal(
      (
        await request(
          configured.app,
          'POST',
          `/api/tutor/conversations/${conversationId}/messages`,
          {
            question: 'One more question',
          },
          cookie,
        )
      ).status,
      429,
    );
    assert.equal(
      (
        await request(
          configured.app,
          'GET',
          `/api/tutor/conversations/${conversationId}`,
          undefined,
          cookie,
        )
      ).body.conversation.messages.length,
      4,
    );
    assert.equal(providerRequests.length, 2);
    assert.equal(providerRequests[0].headers.Authorization, `Bearer ${parentKey}`);
    assert.equal(JSON.parse(providerRequests[0].body).store, false);
    assert.equal(
      (await request(configured.app, 'POST', '/api/auth/parent-connection/request', {}, cookie))
        .status,
      200,
    );
    const disconnectToken = /token=([a-f0-9]{64})/.exec(emails[2].text)[1];
    assert.equal(
      (
        await request(configured.app, 'POST', '/api/auth/parent-connection/disconnect', {
          token: disconnectToken,
        })
      ).status,
      200,
    );
    assert.equal(
      (await request(configured.app, 'GET', '/api/tutor/conversations', undefined, cookie)).status,
      403,
    );
  } finally {
    configured.close();
  }
});
