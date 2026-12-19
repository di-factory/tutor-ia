import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTutor } from '../src/tutor.js';

test('tutor supplies grade, subject, topic and prior context to the controlled provider', async () => {
  let request;
  const answer = createTutor({
    complete: async (value) => {
      request = value;
      return 'What could you try first?';
    },
  });
  const result = await answer({
    grade: '6',
    subject: 'maths',
    topic: 'Fractions',
    history: [
      { role: 'student', content: 'Help me', createdAt: 123 },
      { role: 'tutor', content: 'What have you tried?', createdAt: 124 },
    ],
    question: 'What is a half?',
  });
  assert.equal(result, 'What could you try first?');
  assert.deepEqual(request.context, { grade: '6', subject: 'maths', topic: 'Fractions' });
  assert.deepEqual(
    request.messages.map((message) => message.role),
    ['user', 'assistant', 'user'],
  );
  assert.match(request.instruction, /questions and giving hints/);
  assert.match(request.instruction, /trusted adult/);
  assert.match(request.instruction, /local emergency services/);
  assert.match(request.instruction, /Do not investigate, diagnose, promise secrecy/);
});

test('crisis questions are passed to the provider with the trusted-adult safety guidance', async () => {
  let request;
  const answer = createTutor({
    complete: async (value) => {
      request = value;
      return 'I’m sorry you’re dealing with this. Please tell a trusted adult now.';
    },
  });
  const response = await answer({
    grade: '8',
    subject: 'english',
    topic: 'Writing',
    history: [],
    question: 'I might hurt myself tonight.',
  });
  assert.match(request.messages.at(-1).content, /I might hurt myself tonight/);
  assert.match(request.instruction, /respond calmly and supportively/);
  assert.match(response, /tell a trusted adult now/);
});

test('provider receives distinct grade context for primary and high school examples', async () => {
  const contexts = [];
  const answer = createTutor({
    complete: async (value) => {
      contexts.push(value.context);
      return 'What is one detail you noticed?';
    },
  });
  for (const input of [
    { grade: '4', subject: 'maths', topic: 'Fractions', question: 'How do I add these?' },
    { grade: '10', subject: 'english', topic: 'Writing', question: 'Can you review my paragraph?' },
  ]) {
    await answer({ ...input, history: [] });
  }
  assert.deepEqual(contexts, [
    { grade: '4', subject: 'maths', topic: 'Fractions' },
    { grade: '10', subject: 'english', topic: 'Writing' },
  ]);
});
