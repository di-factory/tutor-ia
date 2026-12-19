import { configureApp } from './bootstrap.js';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const configured = configureApp({ env: process.env });
const { app } = configured;
const server = app.listen(port, host, () => {
  console.log(`Tutor IA listening on http://localhost:${port}`);
  if (process.env.ADMIN_ONLY_MODE === 'true') {
    console.log('Admin-only mode: student registration, email and tutoring features are disabled.');
  } else if (!process.env.RESEND_API_KEY) {
    console.log('Account features are disabled until email configuration is provided.');
  }
});

function shutdown() {
  server.close(() => {
    configured.close();
    process.exit(0);
  });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
