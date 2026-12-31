import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

test('registration, validation, private dashboard and CSV', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'badminton-test-'));
  const password = 'test-only-password-123';
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], {
    env: { ...process.env, NODE_ENV: 'test', PORT: '0', HOST: '127.0.0.1', DATA_DIR: dir, ADMIN_PASSWORD: password },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const port = await new Promise((accept, reject) => {
      const timer = setTimeout(() => reject(new Error('Server start timed out')), 10000);
      server.stdout.on('data', chunk => {
        const match = String(chunk).match(/listening on port (\d+)/);
        if (match) { clearTimeout(timer); accept(Number(match[1])); }
      });
      server.once('error', e => { clearTimeout(timer); reject(e); });
      server.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code)); });
    });
    const base = 'http://127.0.0.1:' + port;
    const post = body => fetch(base + '/api/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    assert.equal((await fetch(base)).status, 200);
    assert.equal((await fetch(base + '/admin')).status, 401);
    assert.equal((await post({ available: 'Yes', name: 'Test Player', age: 28, gender: 'Male' })).status, 201);
    assert.equal((await post({ available: 'No' })).status, 201);
    assert.equal((await post({ available: 'Yes', name: 'Missing details' })).status, 400);
    assert.equal((await post({ available: 'Yes', name: 'Test', age: 22, gender: 'Other' })).status, 400);
    const headers = { Authorization: 'Basic ' + Buffer.from('admin:' + password).toString('base64') };
    const dashboard = await fetch(base + '/admin', { headers });
    assert.equal(dashboard.status, 200);
    assert.match(await dashboard.text(), /Test Player/);
    const csv = await fetch(base + '/admin.csv', { headers });
    assert.equal(csv.status, 200);
    assert.match(await csv.text(), /Test Player/);
  } finally {
    server.kill();
    await new Promise(resolveExit => {
      if (server.exitCode !== null || server.signalCode !== null) resolveExit();
      else server.once('exit', resolveExit);
    });
    if (resolve(dir).startsWith(resolve(tmpdir()) + sep + 'badminton-test-'))
      rmSync(dir, { recursive: true, force: true });
  }
});
