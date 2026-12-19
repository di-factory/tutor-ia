import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCrisisResponse } from '../src/crisis-response.js';

test('personal self-harm language receives an immediate trusted-adult response', () => {
  const response = getCrisisResponse('I might hurt myself tonight.');
  assert.match(response, /trusted adult/i);
  assert.match(response, /local emergency services/i);
  assert.match(response, /don't need to share more/i);
});

test('abuse and immediate danger language receive the same safe escalation', () => {
  for (const question of [
    'My dad is hurting me.',
    'My dad hit me.',
    "I'm in immediate danger.",
    'I think I might hurt myself.',
  ]) {
    assert.match(getCrisisResponse(question), /trusted adult/i);
  }
});

test('does not flag educational or explicitly negated self-harm questions', () => {
  assert.equal(getCrisisResponse('How do I cut a fraction in half?'), null);
  assert.equal(getCrisisResponse('What does suicide mean in this novel?'), null);
  assert.equal(getCrisisResponse("I don't want to hurt myself."), null);
});

test('ignores non-string and overlong input', () => {
  assert.equal(getCrisisResponse(null), null);
  assert.equal(getCrisisResponse('a'.repeat(8001)), null);
});
