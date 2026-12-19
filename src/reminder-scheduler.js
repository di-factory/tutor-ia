const zoneWeekdays = new Map([
  ['Sun', 0],
  ['Mon', 1],
  ['Tue', 2],
  ['Wed', 3],
  ['Thu', 4],
  ['Fri', 5],
  ['Sat', 6],
]);

function localParts(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    weekday: zoneWeekdays.get(value.weekday),
    time: `${value.hour}:${value.minute}`,
    occurrence: `${value.year}-${value.month}-${value.day}T${value.hour}:${value.minute}`,
  };
}

export async function runDueReminders({
  learningRecords,
  sendStudyReminderEmail,
  now = Date.now(),
  timeZone = 'America/Mexico_City',
}) {
  if (!learningRecords || typeof sendStudyReminderEmail !== 'function') {
    throw new Error('Reminder store and email delivery are required.');
  }
  const local = localParts(new Date(now), timeZone);
  let claimed = 0;
  let deliveries = 0;
  for (const schedule of learningRecords.listReminderSchedules()) {
    if (
      schedule.paused ||
      schedule.localTime !== local.time ||
      !schedule.days.includes(local.weekday)
    ) {
      continue;
    }
    if (!learningRecords.claimReminderOccurrence(schedule.studentId, local.occurrence, now))
      continue;
    claimed += 1;
    const recipients = new Set([schedule.parentEmail]);
    if (schedule.studentEmailVerified) recipients.add(schedule.studentEmail);
    const results = await Promise.allSettled(
      [...recipients].map((to) => sendStudyReminderEmail({ to })),
    );
    deliveries += results.filter((result) => result.status === 'fulfilled').length;
  }
  return { claimed, deliveries };
}

export function createReminderScheduler({
  learningRecords,
  sendStudyReminderEmail,
  now = () => Date.now(),
  setIntervalFn = globalThis.setInterval,
  clearIntervalFn = globalThis.clearInterval,
  intervalMs = 60_000,
} = {}) {
  let timer = null;
  let running = false;
  async function run() {
    if (running) return { claimed: 0, deliveries: 0 };
    running = true;
    try {
      return await runDueReminders({ learningRecords, sendStudyReminderEmail, now: now() });
    } finally {
      running = false;
    }
  }
  return {
    run,
    start() {
      if (timer) return;
      void run().catch(() => {});
      timer = setIntervalFn(() => void run().catch(() => {}), intervalMs);
      timer.unref?.();
    },
    stop() {
      if (timer) clearIntervalFn(timer);
      timer = null;
    },
  };
}
