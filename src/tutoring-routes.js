import { Router } from 'express';
import { getCrisisResponse } from './crisis-response.js';
import { readSessionCookie } from './session-cookie.js';
import { ImageAttachmentError, readImageAttachment } from './image-input.js';
import { defaultSummaryTemplate, isValidSessionSummary } from './summary-template.js';
import { isValidStudyPlan, parseSuggestedPlan } from './study-plan.js';

export function createTutoringRouter({
  accounts,
  conversations,
  answerQuestion,
  usage,
  parentConnection,
  recordOperationalEvent,
  learningRecords,
  generateSummary,
  suggestStudyPlan,
  adminStore,
}) {
  const router = Router();
  function recordEvent(student, conversation, eventType) {
    try {
      recordOperationalEvent?.({
        studentId: student.id,
        eventType,
        grade: student.grade,
        subject: conversation.subject,
        topic: conversation.topic,
      });
    } catch {
      // Operational metrics must not change the tutoring response path.
    }
  }
  router.use(async (request, response, next) => {
    response.set('Cache-Control', 'no-store');
    const student = accounts.getSession(readSessionCookie(request));
    if (!student) return response.status(401).json({ error: 'Sign in required.' });
    if (!student.approved)
      return response.status(403).json({ error: 'Parent approval is required.' });
    const crisisRoute =
      request.method === 'POST' && /^\/conversations\/[^/]+\/messages$/.test(request.path);
    const summaryReadRoute =
      request.method === 'GET' && /^\/conversations\/[^/]+\/summary$/.test(request.path);
    const planReadRoute = request.method === 'GET' && request.path === '/plans';
    const reminderRoute =
      /^\/(?:reminders)$/.test(request.path) && ['GET', 'POST'].includes(request.method);
    const crisisReply = crisisRoute ? getCrisisResponse(request.body?.question) : null;
    let connection;
    if (crisisReply || summaryReadRoute || planReadRoute || reminderRoute) {
      response.locals.crisisReply = crisisReply;
    } else {
      try {
        connection = await parentConnection?.getForStudent(student.id);
      } catch {
        return response.status(503).json({ error: 'Parent connection is unavailable.' });
      }
      if (!connection) {
        return response.status(403).json({ error: 'Ask your parent to connect their account.' });
      }
    }
    if (request.method === 'POST' && !request.is('application/json')) {
      return response.status(415).json({ error: 'JSON required.' });
    }
    response.locals.student = student;
    response.locals.parentConnection = connection;
    next();
  });

  router.get('/conversations', (_request, response) => {
    return response.json({ conversations: conversations.list(response.locals.student.id) });
  });

  router.get('/usage', (_request, response) => {
    return response.json(usage.status(response.locals.student.id));
  });

  router.get('/plans', (_request, response) => {
    return response.json({
      plan: learningRecords?.getPlanForStudent?.(response.locals.student.id) || null,
    });
  });

  router.get('/reminders', (_request, response) => {
    return response.json({
      preferences: learningRecords?.getReminderPreferences?.(response.locals.student.id) || null,
    });
  });

  router.post('/reminders', (request, response) => {
    const { days, localTime } = request.body || {};
    if (
      !Array.isArray(days) ||
      !days.length ||
      days.length > 7 ||
      days.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
      typeof localTime !== 'string' ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(localTime)
    ) {
      return response
        .status(400)
        .json({ error: 'Choose one or more days and a valid local time.' });
    }
    try {
      return response.json({
        preferences: learningRecords.saveReminderPreferences(response.locals.student.id, {
          days,
          localTime,
        }),
      });
    } catch {
      return response
        .status(400)
        .json({ error: 'Choose one or more days and a valid local time.' });
    }
  });

  router.post('/plans', async (request, response) => {
    const { goal, targetDate } = request.body || {};
    if (
      !isValidStudyPlan(goal, targetDate, [
        { weekNumber: 1, title: 'Plan check', topic: 'Plan check' },
      ])
    ) {
      return response
        .status(400)
        .json({ error: 'Enter a goal (up to 240 characters) and a future target date.' });
    }
    if (!learningRecords || typeof suggestStudyPlan !== 'function') {
      return response.status(503).json({ error: 'Study plans are temporarily unavailable.' });
    }
    try {
      const suggestion = await suggestStudyPlan({
        grade: response.locals.student.grade,
        subject: request.body.subject || 'general',
        topic: request.body.topic || goal.trim(),
        goal: goal.trim(),
        targetDate,
        connection: response.locals.parentConnection,
      });
      const sessions = parseSuggestedPlan(suggestion);
      const plan = learningRecords.savePlan(response.locals.student.id, {
        goal,
        targetDate,
        sessions,
      });
      return response.status(201).json({ plan });
    } catch {
      return response
        .status(503)
        .json({ error: 'The study plan could not be created. Try again.' });
    }
  });

  router.patch('/plans', (request, response) => {
    const current = learningRecords?.getPlanForStudent?.(response.locals.student.id);
    if (!current) return response.status(404).json({ error: 'Study plan not found.' });
    const { goal, targetDate, sessions } = request.body || {};
    if (!isValidStudyPlan(goal, targetDate, sessions)) {
      return response
        .status(400)
        .json({ error: 'Check the goal, future target date, and study sessions.' });
    }
    return response.json({
      plan: learningRecords.savePlan(response.locals.student.id, { goal, targetDate, sessions }),
    });
  });

  router.post('/plans/sessions/:sessionId/completion', (request, response) => {
    const sessionId = Number(request.params.sessionId);
    if (
      !Number.isSafeInteger(sessionId) ||
      sessionId < 1 ||
      typeof request.body?.completed !== 'boolean'
    ) {
      return response.status(400).json({ error: 'Choose a valid completion state.' });
    }
    const plan = learningRecords?.setPlanSessionCompleted?.(
      response.locals.student.id,
      sessionId,
      request.body.completed,
    );
    return plan
      ? response.json({ plan })
      : response.status(404).json({ error: 'Study session not found.' });
  });

  router.post('/conversations', (request, response) => {
    try {
      const { subject, topic } = request.body || {};
      return response
        .status(201)
        .json({ conversation: conversations.create(response.locals.student.id, subject, topic) });
    } catch {
      return response.status(400).json({ error: 'Choose a valid subject and topic.' });
    }
  });

  router.get('/conversations/:id', (request, response) => {
    const conversation = conversations.get(response.locals.student.id, request.params.id);
    return conversation
      ? response.json({ conversation })
      : response.status(404).json({ error: 'Conversation not found.' });
  });

  router.get('/conversations/:id/summary', (request, response) => {
    if (!learningRecords) return response.status(503).json({ error: 'Summaries are unavailable.' });
    const summary = learningRecords.getSummaryForStudent(
      response.locals.student.id,
      request.params.id,
    );
    return summary
      ? response.json({ summary })
      : response.status(404).json({ error: 'Summary not found.' });
  });

  router.post('/conversations/:id/finish', async (request, response) => {
    const student = response.locals.student;
    const conversation = conversations.get(student.id, request.params.id);
    if (!conversation) return response.status(404).json({ error: 'Conversation not found.' });
    if (!learningRecords || typeof generateSummary !== 'function') {
      return response.status(503).json({ error: 'Summaries are temporarily unavailable.' });
    }
    const existing = learningRecords.getSummaryForStudent(student.id, conversation.id);
    if (existing) return response.json({ summary: existing });
    try {
      const template = adminStore?.getSummaryTemplate?.() || defaultSummaryTemplate;
      const content = await generateSummary({
        grade: student.grade,
        subject: conversation.subject,
        topic: conversation.topic,
        messages: conversation.messages,
        template,
        connection: response.locals.parentConnection,
      });
      if (!isValidSessionSummary(content)) throw new Error('Invalid summary.');
      const summary = learningRecords.saveSummary(student.id, conversation.id, content);
      return summary
        ? response.status(201).json({ summary })
        : response.status(404).json({ error: 'Conversation not found.' });
    } catch {
      return response
        .status(503)
        .json({ error: 'The session summary could not be created. Try again.' });
    }
  });

  router.post('/conversations/:id/messages', async (request, response) => {
    const student = response.locals.student;
    const conversation = conversations.get(student.id, request.params.id);
    if (!conversation) return response.status(404).json({ error: 'Conversation not found.' });
    const question = request.body?.question;
    if (typeof question !== 'string' || !question.trim() || question.length > 8000) {
      return response.status(400).json({ error: 'Enter a question of up to 8000 characters.' });
    }
    let image;
    try {
      image = readImageAttachment(request.body);
    } catch (error) {
      if (!(error instanceof ImageAttachmentError)) throw error;
      return response.status(error.status).json({ error: error.message });
    }
    const storedQuestion = image
      ? `${question.trim()}\n[Photo attached (${image.mimeType}); image was not stored]`
      : question.trim();
    if (response.locals.crisisReply) {
      if (
        !conversations.appendExchange(
          student.id,
          conversation.id,
          storedQuestion,
          response.locals.crisisReply,
        )
      ) {
        return response.status(404).json({ error: 'Conversation not found.' });
      }
      recordEvent(student, conversation, 'answer.success');
      return response.json({
        answer: response.locals.crisisReply,
        safetyResponse: true,
        ...usage.status(student.id),
      });
    }
    const allowance = usage.reserve(student.id);
    if (!allowance.reservation) {
      recordEvent(student, conversation, 'quota.exhausted');
      return response
        .status(429)
        .json({ error: 'Daily limit reached.', remaining: 0, resetAt: allowance.resetAt });
    }
    try {
      const answer = await answerQuestion({
        grade: student.grade,
        subject: conversation.subject,
        topic: conversation.topic,
        history: conversation.messages,
        question: question.trim(),
        image,
        connection: response.locals.parentConnection,
      });
      if (typeof answer !== 'string' || !answer.trim() || answer.length > 8000)
        throw new Error('Invalid answer.');
      if (typeof accounts.isAvailable === 'function' && !accounts.isAvailable(student.id)) {
        usage.release(allowance.reservation);
        return response.status(403).json({ error: 'This account is unavailable.' });
      }
      if (!conversations.appendExchange(student.id, conversation.id, storedQuestion, answer)) {
        usage.release(allowance.reservation);
        return response.status(404).json({ error: 'Conversation not found.' });
      }
      usage.complete(allowance.reservation);
      recordEvent(student, conversation, 'answer.success');
      recordEvent(student, conversation, 'quota.used');
      return response.json({ answer: answer.trim(), ...usage.status(student.id) });
    } catch (error) {
      usage.release(allowance.reservation);
      recordEvent(student, conversation, 'provider.failure');
      if (error.code === 'PARENT_CONNECTION_REVOKED') {
        parentConnection.disconnect(student.id);
        return response
          .status(403)
          .json({ error: 'Parent AI access needs attention. Ask your parent to reconnect it.' });
      }
      return response
        .status(503)
        .json({ error: 'The tutor is temporarily unavailable. Please try again later.' });
    }
  });
  return router;
}
