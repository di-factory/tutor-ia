import { URL } from 'node:url';

export function createApprovalMailer({ baseUrl, deliver }) {
  const origin = new URL(baseUrl);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('Invalid approval URL.');
  }

  return async ({ to, token }) => {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      throw new Error('Invalid approval token.');
    }
    const link = new URL('/approve', origin);
    link.searchParams.set('token', token);
    await deliver({
      to,
      subject: 'Approve access to Tutor IA',
      text: `A student requested access to Tutor IA. Review and approve their request here: ${link.href}\n\nIf you did not expect this request, you can ignore this email.`,
    });
  };
}

export function createParentConnectionMailer({ baseUrl, deliver }) {
  const origin = new URL(baseUrl);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('Invalid parent connection URL.');
  }
  return async ({ to, token }) => {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      throw new Error('Invalid parent connection token.');
    }
    const link = new URL('/parent-connect', origin);
    link.searchParams.set('token', token);
    await deliver({
      to,
      subject: 'Connect or disconnect Tutor IA AI access',
      text: `A student requested a parent connection link for Tutor IA. Open this link to connect or disconnect your AI API key: ${link.href}\n\nAPI usage is billed separately from ChatGPT subscriptions. If you did not expect this request, you can ignore this email.`,
    });
  };
}

export function createPasswordResetMailer({ baseUrl, deliver }) {
  const origin = new URL(baseUrl);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('Invalid password reset URL.');
  }
  return async ({ to, token }) => {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      throw new Error('Invalid password reset token.');
    }
    const link = new URL('/reset-password', origin);
    link.searchParams.set('token', token);
    await deliver({
      to,
      subject: 'Reset a student password',
      text: `Use this one-time link to reset the student password: ${link.href}\n\nThe link expires in one hour. If you did not request this, you can ignore this email.`,
    });
  };
}

export function createPasswordChangedMailer({ deliver }) {
  return async ({ to }) => {
    await deliver({
      to,
      subject: 'Tutor IA student password changed',
      text: 'The password for the associated Tutor IA student account was changed. If you did not expect this, contact the parent and request another password reset.',
    });
  };
}

export function createParentSignInMailer({ baseUrl, deliver }) {
  const origin = new URL(baseUrl);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('Invalid parent sign-in URL.');
  }
  return async ({ to, token }) => {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      throw new Error('Invalid parent sign-in token.');
    }
    const link = new URL('/parent-dashboard', origin);
    link.searchParams.set('token', token);
    await deliver({
      to,
      subject: 'Sign in to the Tutor IA parent dashboard',
      text: `Open this one-time link to view your student's Tutor IA learning summaries: ${link.href}\n\nThe link expires in 15 minutes. If you did not request this, you can ignore this email.`,
    });
  };
}

export function createStudentEmailVerificationMailer({ baseUrl, deliver }) {
  const origin = new URL(baseUrl);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('Invalid verification URL.');
  }
  return async ({ to, token }) => {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
      throw new Error('Invalid verification token.');
    const link = new URL('/verify-email', origin);
    link.searchParams.set('token', token);
    await deliver({
      to,
      subject: 'Verify your Tutor IA student email',
      text: `Confirm your email to receive Tutor IA study reminders: ${link.href}\n\nThis link expires in one hour. If you did not request this, you can ignore this email.`,
    });
  };
}

export function createStudyReminderMailer({ deliver }) {
  return async ({ to }) => {
    await deliver({
      to,
      subject: 'A reminder for your Tutor IA study plan',
      text: 'Your scheduled study reminder is here. Sign in to Tutor IA to review your study plan.',
    });
  };
}
