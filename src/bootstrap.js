import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { URL } from 'node:url';
import { createAccounts } from './accounts.js';
import { createApp } from './app.js';
import {
  createApprovalMailer,
  createParentConnectionMailer,
  createParentSignInMailer,
  createPasswordChangedMailer,
  createPasswordResetMailer,
  createStudentEmailVerificationMailer,
  createStudyReminderMailer,
} from './approval-email.js';
import { createConversations } from './conversations.js';
import { createOpenAICompletion } from './openai-api.js';
import { createLearningAssistant } from './learning-assistant.js';
import { createLearningRecords } from './learning-records.js';
import { createParentConnection } from './parent-connection.js';
import { createParentAccess } from './parent-access.js';
import { createResendDelivery } from './resend.js';
import { createTutor } from './tutor.js';
import { mexicoCityDailyWindow } from './daily-window.js';
import { createUsage } from './usage.js';
import { createAdminStore } from './admin-store.js';
import { createReminderScheduler } from './reminder-scheduler.js';

export function configureApp({
  env,
  databasePath = env?.DATABASE_PATH || 'data/tutor.sqlite',
  request,
  schedulerOptions = {},
} = {}) {
  const { RESEND_API_KEY: apiKey, RESEND_FROM: from, APP_BASE_URL: baseUrl } = env || {};
  if (env?.ADMIN_ONLY_MODE === 'true') {
    const encryptionKey = env.ADMIN_MFA_ENCRYPTION_KEY;
    if (!/^[a-f0-9]{64}$/i.test(encryptionKey || '')) {
      throw new Error('Admin-only mode requires ADMIN_MFA_ENCRYPTION_KEY to be 32 bytes of hex.');
    }
    if (databasePath === ':memory:') {
      throw new Error('Admin-only mode requires a persistent DATABASE_PATH.');
    }
    mkdirSync(dirname(databasePath), { recursive: true });
    const accounts = createAccounts(databasePath);
    const allowPasswordOnlyDevelopment = env.NODE_ENV === 'development';
    const adminStore = createAdminStore(databasePath, {
      defaultLimit: Number(env.DAILY_QUESTION_LIMIT || 10),
      encryptionKey,
      allowPasswordOnlyDevelopment,
    });
    const host = env.HOST || '127.0.0.1';
    const localDevelopment =
      env.NODE_ENV === 'development' && ['127.0.0.1', 'localhost', '::1'].includes(host);
    const app = createApp({
      accounts,
      adminStore,
      adminOnlyMode: true,
      allowPasswordOnlyDevelopment,
      secureCookies: !localDevelopment,
    });
    return {
      app,
      close: () => {
        adminStore.close();
        accounts.close();
      },
    };
  }
  if (!apiKey && !from && !baseUrl) return { app: createApp(), close: () => {} };
  if (!apiKey || !from || !baseUrl) {
    throw new Error('Set RESEND_API_KEY, RESEND_FROM and APP_BASE_URL together.');
  }
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error('APP_BASE_URL must use HTTPS except on localhost.');
  }
  const deliver = createResendDelivery({ apiKey, from, request });
  const sendApprovalEmail = createApprovalMailer({ baseUrl, deliver });
  const sendParentConnectionEmail = createParentConnectionMailer({ baseUrl, deliver });
  const sendParentSignInEmail = createParentSignInMailer({ baseUrl, deliver });
  const sendPasswordResetEmail = createPasswordResetMailer({ baseUrl, deliver });
  const sendPasswordChangedEmail = createPasswordChangedMailer({ deliver });
  const sendStudentEmailVerificationEmail = createStudentEmailVerificationMailer({
    baseUrl,
    deliver,
  });
  const sendStudyReminderEmail = createStudyReminderMailer({ deliver });
  const encryptionKey = env.PARENT_KEY_ENCRYPTION_KEY;
  if (!/^[a-f0-9]{64}$/i.test(encryptionKey || '')) {
    throw new Error('Set PARENT_KEY_ENCRYPTION_KEY to 32 bytes of hex.');
  }
  if (databasePath === 'data/tutor.sqlite') mkdirSync('data', { recursive: true });
  const accounts = createAccounts(databasePath);
  const parentAccess = createParentAccess({
    filename: databasePath,
    isApprovedParentEmail: accounts.hasApprovedParentEmail,
  });
  const adminStore = createAdminStore(databasePath, {
    defaultLimit: Number(env.DAILY_QUESTION_LIMIT || 10),
    encryptionKey: env.ADMIN_MFA_ENCRYPTION_KEY,
  });
  const parentConnection = createParentConnection({ filename: databasePath, encryptionKey });
  const conversations = createConversations(databasePath);
  const learningRecords = createLearningRecords({
    filename: databasePath,
    accounts,
    conversations,
  });
  const usage = createUsage({
    filename: databasePath,
    limitFor: (studentId) => adminStore.getEffectiveLimit(studentId),
    windowFor: mexicoCityDailyWindow,
  });
  const complete = createOpenAICompletion({ model: env.OPENAI_MODEL || 'gpt-6.3-astra', request });
  const answerQuestion = createTutor({ complete });
  const learningAssistant = createLearningAssistant({ complete });
  const reminderScheduler = createReminderScheduler({
    learningRecords,
    sendStudyReminderEmail,
    ...schedulerOptions,
  });
  const app = createApp({
    accounts,
    adminStore,
    recordOperationalEvent: adminStore.recordOperationalEvent,
    parentConnection,
    parentAccess,
    sendParentConnectionEmail,
    sendParentSignInEmail,
    usage,
    conversations,
    learningRecords,
    answerQuestion,
    generateSummary: learningAssistant.generateSummary,
    suggestStudyPlan: learningAssistant.suggestStudyPlan,
    sendApprovalEmail,
    sendPasswordResetEmail,
    sendPasswordChangedEmail,
    sendStudentEmailVerificationEmail,
    sendStudyReminderEmail,
    secureCookies: url.protocol === 'https:',
  });
  reminderScheduler.start();
  return {
    app,
    close: () => {
      reminderScheduler.stop();
      usage.close();
      adminStore.close();
      conversations.close();
      learningRecords.close();
      parentConnection.close();
      parentAccess.close();
      accounts.close();
    },
  };
}
