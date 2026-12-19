import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

async function renderSession({ approved, tutorStatus = 403 }) {
  const elements = new Map();
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, {
          hidden: false,
          textContent: '',
          addEventListener() {},
          replaceChildren() {},
        });
      }
      return elements.get(selector);
    },
  };
  const fetch = async (url) => {
    if (url === '/api/auth/session')
      return { ok: true, status: 200, json: async () => ({ student: { approved } }) };
    return { ok: false, status: tutorStatus, json: async () => ({ error: 'Unavailable' }) };
  };
  runInNewContext(readFileSync('public/app.js', 'utf8'), {
    document,
    fetch,
    location: { pathname: '/' },
  });
  await new Promise((resolve) => setImmediate(resolve));
  return elements;
}

test('pending students see parent approval status and no tutor', async () => {
  const elements = await renderSession({ approved: false });
  assert.match(elements.get('#session-status').textContent, /waiting for parent approval/);
  assert.equal(elements.get('#tutoring').hidden, true);
});

test('approved students without a parent connection see what is needed', async () => {
  const elements = await renderSession({ approved: true });
  assert.match(elements.get('#session-status').textContent, /Ask them to set up AI access/);
  assert.equal(elements.get('#tutoring').hidden, true);
});
