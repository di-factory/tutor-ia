import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { Duplex } from 'node:stream';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { createAccounts } from '../src/accounts.js';
import { createAdminStore } from '../src/admin-store.js';
import { createApp } from '../src/app.js';

async function request(app, method, path) {
  const server = createServer(app);
  const chunks = [];
  const socket = new Duplex({
    read() {},
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });
  const done = new Promise((resolve, reject) => {
    socket.on('finish', resolve);
    socket.on('error', reject);
  });
  server.emit('connection', socket);
  socket.push(`${method} ${path} HTTP/1.1\r\nHost: example.test\r\nConnection: close\r\n\r\n`);
  await done;
  const raw = Buffer.concat(chunks).toString();
  const [headers, payload] = raw.split('\r\n\r\n');
  return { status: Number(headers.split(' ')[1]), headers, payload };
}

test('configured app serves Admin UI, while synthetic demo blocks Admin routes', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tutor-admin-ui-'));
  const filename = join(directory, 'accounts.sqlite');
  const accounts = createAccounts(filename);
  const adminStore = createAdminStore(filename, { encryptionKey: 'ab'.repeat(32) });
  const configured = createApp({ accounts, adminStore, sendApprovalEmail: async () => {} });
  const student = accounts.register({
    email: 'demo@example.test',
    parentEmail: 'parent@example.test',
    grade: '6',
    password: 'demo-password-long-enough',
  });
  const demo = createApp({ accounts, demoMode: true, demoStudentId: student.id });
  try {
    const page = await request(configured, 'GET', '/admin');
    assert.equal(page.status, 200);
    assert.match(page.payload, /Admin sign in/);
    assert.match(page.payload, /summary-template-form/);
    assert.match(page.payload, /summary-template-preview/);
    assert.equal((await request(configured, 'GET', '/admin.js')).status, 200);
    const renderer = await request(configured, 'GET', '/markdown.js');
    assert.equal(renderer.status, 200);
    assert.match(renderer.payload, /textContent/);
    assert.doesNotMatch(renderer.payload, /innerHTML/);
    assert.equal((await request(configured, 'GET', '/admin.css')).status, 200);
    assert.equal((await request(demo, 'GET', '/admin')).status, 404);
    assert.equal((await request(demo, 'POST', '/api/admin/login')).status, 404);
  } finally {
    adminStore.close();
    accounts.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
