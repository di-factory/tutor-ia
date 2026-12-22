const urgentReply =
  "I'm sorry you're dealing with this. Your safety matters, and you deserve help. Please tell a trusted adult you feel safe with now, such as a teacher or school counselor. If you or someone else is in immediate danger, move somewhere safer if you can and ask that adult to contact local emergency services. You don't need to share more with me.";

const personalCrisisPatterns = [
  /\bi\s+(?:want to|might|may|plan to|am going to|am thinking about|have been thinking about)\s+(?:die|kill myself|hurt myself|harm myself|end my life|self[- ]harm)\b/,
  /\bi\s+(?:think about|think i might|am afraid i might)\s+(?:die|kill myself|hurt myself|harm myself|end my life|self[- ]harm)\b/,
  /\bi(?:'m| am)\s+(?:suicidal|being (?:abused|hit|hurt|threatened))\b/,
  /\bi\s+(?:don't|do not)\s+want\s+to\s+(?:live|be alive)\b/,
  /\b(?:someone|he|she|they|my (?:parent|mom|mother|dad|father|guardian|relative|partner))\s+(?:is\s+)?(?:hit(?:ting)?|hurt(?:ing)?|abus(?:ing|ed)|threaten(?:ing|ed)|touch(?:ing|ed))\s+me\b/,
  /\b(?:i am|i'm|we are|we're)\s+(?:in (?:immediate )?danger|not safe|unsafe)\b/,
  /\b(?:my friend|someone i know)\s+(?:said|says|told me)\s+(?:they|he|she)\s+(?:want|wants|might|may)\s+to\s+(?:die|kill themselves|hurt themselves)\b/,
];

export function getCrisisResponse(question) {
  if (typeof question !== 'string' || question.length > 8000) return null;
  const normalized = question.normalize('NFKC').toLowerCase().replace(/[’]/g, "'");
  return personalCrisisPatterns.some((pattern) => pattern.test(normalized)) ? urgentReply : null;
}
