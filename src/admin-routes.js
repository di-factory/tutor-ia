import { createHash } from 'node:crypto';
import { Router } from 'express';
import { isValidSummaryTemplate } from './summary-template.js';

function readAdminCookie(request) {
  const match = /(?:^|;\s*)tutor_admin_session=([a-f0-9]{64})(?:;|$)/.exec(
    request.headers.cookie || '',
  );
  return match?.[1] || '';
}

export function createAdminRouter({
  adminStore,
  accounts,
  sendApprovalEmail,
  secureCookies = true,
  allowPasswordOnlyDevelopment = false,
}) {
  const router = Router();
  const cookieOptions = {
    httpOnly: true,
    secure: secureCookies,
    sameSite: 'strict',
    path: '/',
  };

  router.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    if (request.method === 'POST' && !request.is('application/json')) {
      return response.status(415).json({ error: 'JSON required.' });
    }
    next();
  });

  router.post('/login', (request, response) => {
    const { email, password, code } = request.body || {};
    const address = request.ip || request.socket?.remoteAddress || 'unknown';
    if (!adminStore.loginAllowed(email, address)) {
      adminStore.recordAudit({
        action: 'admin.login.denied',
        outcome: 'denied',
        summary: 'Owner sign-in was rate limited',
      });
      return response.status(429).json({ error: 'Unable to sign in. Try again later.' });
    }
    const admin = adminStore.authenticate(email, password, code);
    if (!admin) {
      adminStore.recordLoginFailure(email, address);
      adminStore.recordAudit({
        action: 'admin.login.denied',
        target: createHash('sha256')
          .update(
            String(email || '')
              .trim()
              .toLowerCase(),
          )
          .digest('hex'),
        outcome: 'denied',
        summary: 'Owner sign-in credentials were rejected',
      });
      return response
        .status(401)
        .json({ error: 'Unable to sign in. Check your details and try again.' });
    }
    adminStore.clearLoginFailures(email, address);
    const token = adminStore.createSession(admin.id);
    adminStore.recordAudit({
      adminId: admin.id,
      action: 'admin.login',
      outcome: 'success',
      summary: allowPasswordOnlyDevelopment
        ? 'Owner signed in with development password-only authentication'
        : 'Owner signed in with second factor',
    });
    response.cookie('tutor_admin_session', token, { ...cookieOptions, maxAge: 8 * 60 * 60 * 1000 });
    return response.json({ admin: { email: admin.email } });
  });

  router.get('/login-mode', (_request, response) => {
    response.set('Cache-Control', 'no-store');
    return response.json({ secondFactorRequired: !allowPasswordOnlyDevelopment });
  });

  router.use((request, response, next) => {
    const admin = adminStore.getSession(readAdminCookie(request));
    if (!admin) {
      adminStore.recordAudit({
        action: 'admin.access.denied',
        target: `${request.method} ${request.path}`.slice(0, 180),
        outcome: 'denied',
        summary: 'Request did not have an active owner session',
      });
      return response.status(401).json({ error: 'Owner sign-in required.' });
    }
    response.locals.admin = admin;
    next();
  });

  router.get('/session', (request, response) => {
    return response.json({ admin: { email: response.locals.admin.email } });
  });

  router.post('/logout', (request, response) => {
    adminStore.revokeSession(readAdminCookie(request));
    adminStore.recordAudit({
      adminId: response.locals.admin.id,
      action: 'admin.logout',
      outcome: 'success',
      summary: 'Owner signed out',
    });
    response.clearCookie('tutor_admin_session', cookieOptions);
    return response.json({ ok: true });
  });

  router.get('/audit', (request, response) => {
    const limit = Number(request.query.limit || 50);
    const before = request.query.before === undefined ? null : Number(request.query.before);
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (before !== null && (!Number.isSafeInteger(before) || before < 1))
    ) {
      return response.status(400).json({ error: 'Invalid audit page.' });
    }
    return response.json({ events: adminStore.listAudit({ limit, before }) });
  });

  router.get('/students', (request, response) => {
    const search = typeof request.query.q === 'string' ? request.query.q : '';
    const limit = Number(request.query.limit || 50);
    if (search.length > 120 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      return response.status(400).json({ error: 'Invalid student search.' });
    }
    return response.json({ students: adminStore.listStudents({ search, limit }) });
  });

  router.get('/students/:id', (request, response) => {
    const studentId = Number(request.params.id);
    if (!Number.isSafeInteger(studentId) || studentId < 1) {
      return response.status(400).json({ error: 'Invalid student account.' });
    }
    const student = adminStore.getStudent(studentId);
    return student
      ? response.json({ student })
      : response.status(404).json({ error: 'Student account not found.' });
  });

  router.post('/students/:id/suspend', (request, response) => {
    return updateStudentStatus(request, response, true);
  });

  router.post('/students/:id/reactivate', (request, response) => {
    return updateStudentStatus(request, response, false);
  });

  function updateStudentStatus(request, response, suspended) {
    const studentId = Number(request.params.id);
    if (!Number.isSafeInteger(studentId) || studentId < 1) {
      return response.status(400).json({ error: 'Invalid student account.' });
    }
    const change = adminStore.setStudentSuspended(studentId, suspended, {
      adminId: response.locals.admin.id,
    });
    if (!change) return response.status(404).json({ error: 'Student account not found.' });
    return response.json({ student: adminStore.getStudent(studentId) });
  }

  router.post('/students/:id/quota', (request, response) => {
    const studentId = Number(request.params.id);
    const limit = request.body?.limit;
    if (
      !Number.isSafeInteger(studentId) ||
      studentId < 1 ||
      !(limit === null || (Number.isSafeInteger(limit) && limit >= 1 && limit <= 1000))
    ) {
      return response
        .status(400)
        .json({ error: 'Enter a daily limit from 1 to 1000 or null to clear it.' });
    }
    const change = adminStore.setStudentLimitOverride(studentId, limit, {
      adminId: response.locals.admin.id,
    });
    if (!change) return response.status(404).json({ error: 'Student account not found.' });
    return response.json({ student: adminStore.getStudent(studentId) });
  });

  router.post('/students/:id/approval/resend', async (request, response) => {
    const studentId = Number(request.params.id);
    const student =
      Number.isSafeInteger(studentId) && studentId > 0 ? adminStore.getStudent(studentId) : null;
    if (!student) return response.status(404).json({ error: 'Student account not found.' });
    if (student.approved) {
      adminStore.recordAudit({
        adminId: response.locals.admin.id,
        action: 'student.approval.resend',
        target: String(studentId),
        outcome: 'denied',
        summary: 'Approval resend refused because parent approval is complete',
      });
      return response.status(409).json({ error: 'Parent approval is already complete.' });
    }
    try {
      await accounts.sendApproval(studentId, sendApprovalEmail);
      adminStore.recordAudit({
        adminId: response.locals.admin.id,
        action: 'student.approval.resend',
        target: String(studentId),
        outcome: 'success',
        summary: 'Pending parent approval email resent',
      });
      return response.json({ sent: true });
    } catch {
      adminStore.recordAudit({
        adminId: response.locals.admin.id,
        action: 'student.approval.resend',
        target: String(studentId),
        outcome: 'failed',
        summary: 'Pending parent approval email could not be sent',
      });
      return response.status(503).json({ error: 'Approval email could not be sent. Try again.' });
    }
  });

  router.get('/settings', (_request, response) => {
    return response.json({
      dailyQuestionLimit: adminStore.getDefaultLimit(),
      summaryTemplate: adminStore.getSummaryTemplate(),
    });
  });

  router.get('/settings/summary-template', (_request, response) => {
    return response.json({ markdown: adminStore.getSummaryTemplate() });
  });

  router.post('/settings/summary-template', (request, response) => {
    const markdown = request.body?.markdown;
    if (!isValidSummaryTemplate(markdown)) {
      adminStore.recordAudit({
        adminId: response.locals.admin.id,
        action: 'settings.summary-template.update',
        outcome: 'denied',
        summary: 'Invalid session summary format rejected',
      });
      return response
        .status(400)
        .json({ error: 'Keep the three required headings and stay under 12,000 characters.' });
    }
    try {
      adminStore.setSummaryTemplate(markdown, { adminId: response.locals.admin.id });
      return response.json({ markdown });
    } catch {
      adminStore.recordAudit({
        adminId: response.locals.admin.id,
        action: 'settings.summary-template.update',
        outcome: 'denied',
        summary: 'Invalid session summary format rejected',
      });
      return response
        .status(400)
        .json({ error: 'Keep the three required headings and stay under 12,000 characters.' });
    }
  });

  router.get('/analytics', (request, response) => {
    const now = Date.now();
    let from;
    let to;
    if (request.query.from !== undefined || request.query.to !== undefined) {
      const { from: fromDate, to: toDate } = request.query;
      if (
        typeof fromDate !== 'string' ||
        typeof toDate !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(fromDate) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(toDate)
      ) {
        return response.status(400).json({ error: 'Choose valid start and end dates.' });
      }
      from = Date.parse(`${fromDate}T00:00:00.000Z`);
      to = Date.parse(`${toDate}T00:00:00.000Z`) + 86400000;
      if (
        !Number.isFinite(from) ||
        !Number.isFinite(to) ||
        new Date(from).toISOString().slice(0, 10) !== fromDate ||
        new Date(to - 86400000).toISOString().slice(0, 10) !== toDate ||
        to <= from ||
        to - from > 365 * 86400000
      ) {
        return response
          .status(400)
          .json({ error: 'Date range must be valid and no longer than 365 days.' });
      }
    } else {
      const days = Number(request.query.days || 7);
      if (![7, 30, 90].includes(days)) {
        return response.status(400).json({ error: 'Choose a 7, 30, or 90 day range.' });
      }
      from = now - days * 86400000;
      to = now + 1;
    }
    return response.json(adminStore.getAnalytics({ from, to }));
  });

  router.post('/settings/daily-limit', (request, response) => {
    const value = request.body?.limit;
    if (!Number.isSafeInteger(value) || value < 1 || value > 1000) {
      adminStore.recordAudit({
        adminId: response.locals.admin.id,
        action: 'settings.daily-limit.update',
        outcome: 'denied',
        summary: 'Invalid default daily question limit rejected',
      });
      return response.status(400).json({ error: 'Enter a daily limit from 1 to 1000.' });
    }
    adminStore.setDefaultLimit(value, { adminId: response.locals.admin.id });
    return response.json({ dailyQuestionLimit: value });
  });

  return router;
}
