import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { Duplex } from 'node:stream';
import { test } from 'node:test';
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
  return { status: Number(headers.split(' ')[1]), body: JSON.parse(payload) };
}

test('health endpoint reports the server is running', async () => {
  const response = await request(createApp(), 'GET', '/health');
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { status: 'ok' });
});
