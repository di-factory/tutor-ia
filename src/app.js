import express from 'express';
import { fileURLToPath, URL } from 'node:url';
import { createAuthRouter } from './auth-routes.js';
import { createTutoringRouter } from './tutoring-routes.js';
import { createAdminRouter } from './admin-routes.js';
import { createParentRouter } from './parent-routes.js';

export function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_request, response, next) => {
    response.set('Referrer-Policy', 'no-referrer');
    response.set(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    next();
  });
  const tutoringMessageJson = express.json({ limit: '7mb' });
  const adminTemplateJson = express.json({ limit: '64kb' });
  app.use((request, response, next) => {
    if (
      request.method === 'POST' &&
      /^\/api\/tutor\/conversations\/[^/]+\/messages$/.test(request.path)
    ) {
      return tutoringMessageJson(request, response, next);
    }
    next();
  });
  app.use((request, response, next) => {
    if (request.method === 'POST' && request.path === '/api/admin/settings/summary-template') {
      return adminTemplateJson(request, response, next);
    }
    next();
  });
  app.use(express.json({ limit: '16kb' }));
  app.get('/health', (_request, response) => response.json({ status: 'ok' }));
  if (options.demoMode) {
    app.get('/api/demo', (_request, response) => response.json({ demo: true }));
    app.get('/admin', (_request, response) => response.status(404).send('Not found.'));
    app.use('/api/admin', (_request, response) =>
      response.status(404).json({ error: 'Not found.' }),
    );
  }
  if (options.demoStudentId) {
    app.get('/demo', (_request, response) => {
      response.cookie('tutor_session', options.accounts.createSession(options.demoStudentId), {
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
        maxAge: 28800000,
      });
      return response.redirect('/');
    });
  }
  if (options.adminStore && !options.demoMode) {
    const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
    app.use('/api/admin', createAdminRouter(options));
    app.get('/admin', (_request, response) => response.sendFile(`${publicDirectory}admin.html`));
    app.get('/admin.js', (_request, response) => response.sendFile(`${publicDirectory}admin.js`));
    app.get('/admin.css', (_request, response) => response.sendFile(`${publicDirectory}admin.css`));
  }
  if (options.accounts && options.sendApprovalEmail) {
    app.use('/api/auth', createAuthRouter(options));
    if (options.parentAccess && options.conversations) {
      app.use('/api/parent', createParentRouter(options));
    }
    if (options.conversations && options.answerQuestion && options.usage) {
      app.use('/api/tutor', createTutoringRouter(options));
    }
    const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
    app.get('/approve', (_request, response) => response.sendFile(`${publicDirectory}index.html`));
    app.get('/reset-password', (_request, response) =>
      response.sendFile(`${publicDirectory}index.html`),
    );
    app.get('/verify-email', (_request, response) =>
      response.sendFile(`${publicDirectory}index.html`),
    );
    app.get('/markdown.js', (_request, response) =>
      response.sendFile(`${publicDirectory}markdown.js`),
    );
    app.get('/parent-connect', (_request, response) =>
      response.sendFile(`${publicDirectory}index.html`),
    );
    if (options.parentAccess) {
      app.get('/parent-dashboard', (_request, response) =>
        response.sendFile(`${publicDirectory}parent.html`),
      );
    }
    app.use(express.static(publicDirectory));
  }
  return app;
}
