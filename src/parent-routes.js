import { Router } from 'express';

function readParentCookie(request) {
  const match = /(?:^|;\s*)tutor_parent_session=([a-f0-9]{64})(?:;|$)/.exec(
    request.headers.cookie || '',
  );
  return match?.[1] || '';
}

export function createParentRouter({ accounts, conversations, parentAccess, learningRecords }) {
  const router = Router();
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  function requireParent(request, response) {
    const parent = parentAccess?.getSession(readParentCookie(request));
    if (!parent) {
      response.status(401).json({ error: 'Parent sign-in required.' });
      return null;
    }
    return parent;
  }

  function overview(parentEmail, student) {
    return {
      student,
      activity: conversations
        .list(student.id)
        .slice(0, 100)
        .map(({ subject, topic, createdAt }) => ({ subject, topic, createdAt })),
      summaries: learningRecords?.listSummariesForParent?.(parentEmail, student.id) || [],
      studyPlan: learningRecords?.getPlanForParent?.(parentEmail, student.id) || null,
      reminderPreferences:
        learningRecords?.getReminderPreferencesForParent?.(parentEmail, student.id) || null,
    };
  }

  router.get('/dashboard', (request, response) => {
    const parent = requireParent(request, response);
    if (!parent) return;
    const students = accounts
      .listApprovedStudentsForParent(parent.email)
      .map((student) => overview(parent.email, student));
    return response.json({ students });
  });

  router.get('/students/:id', (request, response) => {
    const parent = requireParent(request, response);
    if (!parent) return;
    const studentId = Number(request.params.id);
    const student = accounts.getApprovedStudentForParent(parent.email, studentId);
    if (!student) return response.status(404).json({ error: 'Student not found.' });
    return response.json({ overview: overview(parent.email, student) });
  });

  router.post('/students/:id/reminders', (request, response) => {
    const parent = requireParent(request, response);
    if (!parent) return;
    const studentId = Number(request.params.id);
    if (
      !Number.isSafeInteger(studentId) ||
      studentId < 1 ||
      typeof request.body?.paused !== 'boolean'
    ) {
      return response.status(400).json({ error: 'Choose a valid reminder setting.' });
    }
    const preferences = learningRecords?.setRemindersPausedByParent?.(
      parent.email,
      studentId,
      request.body.paused,
    );
    return preferences
      ? response.json({ preferences })
      : response.status(404).json({ error: 'Student not found.' });
  });

  return router;
}
