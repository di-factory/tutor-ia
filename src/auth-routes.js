import { Router } from 'express';
import { createRegistration } from './registration.js';
import { readSessionCookie } from './session-cookie.js';

export function createAuthRouter({
  accounts,
  parentConnection,
  parentAccess,
  sendApprovalEmail,
  sendParentConnectionEmail,
  sendParentSignInEmail,
  sendPasswordResetEmail,
  sendPasswordChangedEmail,
  sendStudentEmailVerificationEmail,
  learningRecords,
  now = () => Date.now(),
  secureCookies = true,
}) {
  const router = Router();
  const registration = createRegistration({ accounts, sendApprovalEmail });
  const cookieOptions = { httpOnly: true, secure: secureCookies, sameSite: 'strict', path: '/' };
  const parentCookieOptions = {
    ...cookieOptions,
    maxAge: 8 * 60 * 60 * 1000,
  };
  const sessionToken = readSessionCookie;
  const parentSessionToken = (request) => {
    const match = /(?:^|;\s*)tutor_parent_session=([a-f0-9]{64})(?:;|$)/.exec(
      request.headers.cookie || '',
    );
    return match?.[1] || '';
  };

  router.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    if (request.method === 'POST' && !request.is('application/json')) {
      return response.status(415).json({ error: 'JSON required.' });
    }
    next();
  });

  router.post('/register', async (request, response) => {
    try {
      const result = await registration.register(request.body || {});
      return response.status(201).json({ approvalEmailSent: result.approvalEmailSent });
    } catch {
      return response
        .status(400)
        .json({ error: 'Account could not be created. Check your details.' });
    }
  });

  router.post('/login', (request, response) => {
    const { email, password } = request.body || {};
    const result = registration.signIn(email, password);
    if (!result) return response.status(401).json({ error: 'Invalid email or password.' });
    response.cookie('tutor_session', result.sessionToken, { ...cookieOptions, maxAge: 28800000 });
    return response.json({ student: result.student });
  });

  router.get('/session', (request, response) => {
    const student = accounts.getSession(sessionToken(request));
    return student
      ? response.json({ student })
      : response.status(401).json({ error: 'Sign in required.' });
  });

  router.post('/email-verification/request', async (request, response) => {
    const student = accounts.getSession(sessionToken(request));
    if (!student) return response.status(401).json({ error: 'Sign in required.' });
    if (!student.approved)
      return response.status(403).json({ error: 'Parent approval is required.' });
    try {
      await learningRecords?.requestStudentEmailVerification(
        student.id,
        student.email,
        sendStudentEmailVerificationEmail,
        now(),
      );
    } catch {
      return response
        .status(503)
        .json({ error: 'Verification email could not be sent. Try again.' });
    }
    return response.json({
      message: 'If your address needs verification, a confirmation link was sent.',
    });
  });

  router.post('/email-verification/confirm', (request, response) => {
    const verified = learningRecords?.verifyStudentEmail(request.body?.token, now());
    return verified
      ? response.json({ verified: true })
      : response.status(400).json({ error: 'This verification link is invalid or expired.' });
  });

  router.post('/logout', (request, response) => {
    accounts.revokeSession(sessionToken(request));
    response.clearCookie('tutor_session', cookieOptions);
    return response.json({ ok: true });
  });

  router.post('/recovery/request', async (request, response) => {
    try {
      await accounts.requestPasswordReset(request.body?.email, sendPasswordResetEmail, {
        now: now(),
      });
    } catch {
      // Keep account existence and email delivery failures out of the public response.
    }
    return response.json({
      message: 'If an approved account matches, a reset link was sent to the parent email.',
    });
  });

  router.post('/recovery/complete', async (request, response) => {
    const reset = accounts.completePasswordReset(
      request.body?.token,
      request.body?.password,
      now(),
    );
    if (!reset) {
      return response.status(400).json({ error: 'This reset link is invalid or expired.' });
    }
    if (typeof sendPasswordChangedEmail === 'function') {
      await Promise.allSettled(
        [...new Set([reset.email, reset.parentEmail])].map((to) =>
          sendPasswordChangedEmail({ to }),
        ),
      );
    }
    return response.json({ reset: true });
  });

  router.post('/parent-login/request', async (request, response) => {
    try {
      await parentAccess?.requestSignIn(request.body?.email, sendParentSignInEmail, now());
    } catch {
      // Keep account existence and email delivery failures out of the public response.
    }
    return response.json({ message: 'If a parent account matches, a sign-in link was emailed.' });
  });

  router.post('/parent-login/confirm', (request, response) => {
    const parent = parentAccess?.consumeSignInToken(request.body?.token, now());
    if (!parent)
      return response.status(400).json({ error: 'This sign-in link is invalid or expired.' });
    response.cookie('tutor_parent_session', parent.sessionToken, {
      ...cookieOptions,
      maxAge: parentCookieOptions.maxAge,
    });
    return response.json({ parent: { email: parent.email } });
  });

  router.get('/parent-login/session', (request, response) => {
    const parent = parentAccess?.getSession(parentSessionToken(request), now());
    return parent
      ? response.json({ parent })
      : response.status(401).json({ error: 'Parent sign-in required.' });
  });

  router.post('/parent-login/logout', (request, response) => {
    parentAccess?.revokeSession(parentSessionToken(request));
    response.clearCookie('tutor_parent_session', cookieOptions);
    return response.json({ ok: true });
  });

  router.post('/approval/resend', async (request, response) => {
    try {
      const sent = await registration.resendApproval(sessionToken(request));
      return sent
        ? response.json({ sent: true })
        : response.status(400).json({ error: 'Approval unavailable.' });
    } catch {
      return response.status(503).json({ error: 'Approval email could not be sent. Try again.' });
    }
  });

  router.post('/approval/confirm', (request, response) => {
    if (!accounts.approve(request.body?.token)) {
      return response.status(400).json({ error: 'Approval link is invalid or expired.' });
    }
    return response.json({ approved: true });
  });

  router.post('/parent-connection/request', async (request, response) => {
    const student = accounts.getSession(sessionToken(request));
    if (!student) return response.status(401).json({ error: 'Sign in required.' });
    const parentEmail = accounts.parentEmailForStudent(student.id);
    if (!parentEmail) return response.status(403).json({ error: 'Parent approval is required.' });
    try {
      await parentConnection.requestConnection(student.id, parentEmail, sendParentConnectionEmail);
      return response.json({ sent: true });
    } catch {
      return response.status(503).json({ error: 'Parent connection email could not be sent.' });
    }
  });

  router.post('/parent-connection/connect', (request, response) => {
    try {
      const connected = parentConnection.setForStudent(request.body?.token, request.body?.apiKey);
      return connected
        ? response.json({ connected: true })
        : response.status(400).json({ error: 'This parent link is invalid or expired.' });
    } catch {
      return response.status(400).json({ error: 'Enter a valid API key and try again.' });
    }
  });

  router.post('/parent-connection/disconnect', (request, response) => {
    const disconnected = parentConnection.disconnectWithToken(request.body?.token);
    return disconnected
      ? response.json({ disconnected: true })
      : response.status(400).json({ error: 'This parent link is invalid or expired.' });
  });

  return router;
}
