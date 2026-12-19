export const defaultSummaryTemplate = `## What we studied
Briefly name the subject and topic, then describe the main idea in student-friendly language.

## What the student understood
Summarize the ideas the student worked through successfully without judging or grading them.

## Next steps
Suggest one or two focused topics or actions for future study. Do not create a separate practice exercise.

## Safety note (only when relevant)
Include a brief, supportive reminder to speak with a trusted adult when a safety concern came up. Do not repeat sensitive details or direct quotes.`;

const requiredHeadings = ['What we studied', 'What the student understood', 'Next steps'];

export function hasRequiredSummarySections(markdown) {
  if (typeof markdown !== 'string') return false;
  const headings = markdown
    .split(/\r?\n/)
    .map((line) => /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)?.[1]?.trim().toLowerCase())
    .filter(Boolean);
  return requiredHeadings.every((heading) => headings.includes(heading.toLowerCase()));
}

export function isValidSessionSummary(markdown) {
  return (
    typeof markdown === 'string' &&
    markdown.trim().length > 0 &&
    markdown.length <= 8000 &&
    hasRequiredSummarySections(markdown)
  );
}

export function isValidSummaryTemplate(markdown) {
  return (
    typeof markdown === 'string' &&
    markdown.trim().length > 0 &&
    markdown.length <= 12000 &&
    hasRequiredSummarySections(markdown)
  );
}
