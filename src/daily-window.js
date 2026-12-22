const localDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const localDateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function parts(formatter, instant) {
  return Object.fromEntries(
    formatter
      .formatToParts(instant)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, Number(value)]),
  );
}

function midnightInMexicoCity(year, month, day) {
  const target = Date.UTC(year, month - 1, day);
  let instant = target;
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const local = parts(localDateTimeFormatter, instant);
    const representedAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    );
    instant += target - representedAsUtc;
  }
  return instant;
}

export function mexicoCityDailyWindow(now = Date.now()) {
  if (!Number.isSafeInteger(now)) throw new Error('Invalid timestamp.');
  const { year, month, day } = parts(localDateFormatter, now);
  const start = midnightInMexicoCity(year, month, day);
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1));
  const resetAt = midnightInMexicoCity(
    nextDate.getUTCFullYear(),
    nextDate.getUTCMonth() + 1,
    nextDate.getUTCDate(),
  );
  return { start, resetAt };
}
