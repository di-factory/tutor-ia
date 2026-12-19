export function isValidStudyPlan(goal, targetDate, sessions, now = Date.now()) {
  if (typeof goal !== 'string' || !goal.trim() || goal.trim().length > 240) return false;
  if (typeof targetDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return false;
  const target = Date.parse(`${targetDate}T00:00:00.000Z`);
  if (!Number.isFinite(target) || new Date(target).toISOString().slice(0, 10) !== targetDate)
    return false;
  if (target <= Date.parse(new Date(now).toISOString().slice(0, 10) + 'T00:00:00.000Z'))
    return false;
  if (!Array.isArray(sessions) || sessions.length < 1 || sessions.length > 16) return false;
  return sessions.every(
    (session) =>
      session &&
      Number.isSafeInteger(session.weekNumber) &&
      session.weekNumber >= 1 &&
      session.weekNumber <= 52 &&
      typeof session.title === 'string' &&
      session.title.trim().length > 0 &&
      session.title.length <= 120 &&
      typeof session.topic === 'string' &&
      session.topic.trim().length > 0 &&
      session.topic.length <= 160,
  );
}

export function parseSuggestedPlan(text, now = Date.now()) {
  let suggestion;
  try {
    suggestion = JSON.parse(text);
  } catch {
    throw new Error('The tutor could not create a study plan. Please try again.');
  }
  if (
    !Array.isArray(suggestion?.sessions) ||
    !isValidStudyPlan('Learning goal', '2999-12-31', suggestion.sessions, now)
  ) {
    throw new Error('The tutor could not create a study plan. Please try again.');
  }
  return suggestion.sessions.map((session) => ({
    weekNumber: session.weekNumber,
    title: session.title.trim(),
    topic: session.topic.trim(),
    completed: false,
  }));
}
