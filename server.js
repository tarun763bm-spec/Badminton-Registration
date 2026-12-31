import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const production = process.env.NODE_ENV === 'production';
const dataDir = resolve(process.env.DATA_DIR || join(root, '.data'));
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
let password = process.env.ADMIN_PASSWORD;
if (!password && production) throw new Error('Set ADMIN_PASSWORD in production.');
if (!password) {
  const path = join(dataDir, 'admin-password.txt');
  try { password = readFileSync(path, 'utf8').trim(); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    password = randomBytes(24).toString('base64url');
    writeFileSync(path, password, { mode: 0o600, flag: 'wx' });
  }
}
if (password.length < 12) throw new Error('Use an ADMIN_PASSWORD of at least 12 characters.');
const digest = s => createHash('sha256').update(s).digest();
const expected = digest('admin:' + password);
const db = new DatabaseSync(join(dataDir, 'registrations.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS registrations (
    id INTEGER PRIMARY KEY, created_at TEXT NOT NULL,
    available TEXT NOT NULL CHECK(available IN ('Yes','No')),
    name TEXT, age INTEGER, gender TEXT
  )`);
const insert = db.prepare('INSERT INTO registrations (created_at, available, name, age, gender) VALUES (?, ?, ?, ?, ?)');
const all = db.prepare('SELECT * FROM registrations ORDER BY id DESC');
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
]);
const attempts = new Map();
function limited(req, key, max, period) {
  const now = Date.now(), id = key + ':' + req.socket.remoteAddress;
  let entry = attempts.get(id);
  if (!entry || now >= entry.until) { entry = { count: 0, until: now + period }; attempts.set(id, entry); }
  return ++entry.count > max;
}
setInterval(() => {
  for (const [key, entry] of attempts) if (entry.until <= Date.now()) attempts.delete(key);
}, 60000).unref();
function escape(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function csvCell(value) {
  let s = String(value ?? '');
  if (/^[\s]*[=+@\-\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
function authorized(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const supplied = digest(Buffer.from(h.slice(6), 'base64'));
  return timingSafeEqual(expected, supplied);
}
function dashboard(rows) {
  const cells = rows.map(r => '<tr>' + [r.id, r.created_at, r.available, r.name, r.age, r.gender]
    .map(v => '<td>' + escape(v) + '</td>').join('') + '</tr>').join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Registration responses</title>
    <link rel="stylesheet" href="/style.css"></head><body><main class="admin">
    <p class="eyebrow">Tournament administration</p><h1>Registration responses</h1>
    <p>${rows.length} responses · ${rows.filter(r => r.available === 'Yes').length} available</p>
    <p><a class="button" href="/admin.csv">Download CSV</a> <a href="/">Registration form</a></p>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Time (UTC)</th><th>Available</th>
    <th>Name</th><th>Age</th><th>Gender</th></tr></thead><tbody>${cells}</tbody></table></div>
    </main></body></html>`;
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
  const json = (status, obj) => send(status, 'application/json; charset=utf-8', JSON.stringify(obj));
  let path;
  try { path = new URL(req.url, 'http://localhost').pathname; }
  catch { return json(400, { error: 'Invalid request.' }); }
  try {
    if (req.method === 'GET' && assets.has(path)) {
      const [file, type] = assets.get(path);
      return send(200, type, readFileSync(join(root, 'public', file)));
    }
    if (req.method === 'GET' && (path === '/admin' || path === '/admin.csv')) {
      if (!authorized(req)) {
        if (limited(req, 'auth', 30, 60000)) return json(429, { error: 'Too many attempts. Try again later.' });
        res.setHeader('WWW-Authenticate', 'Basic realm="Tournament admin", charset="UTF-8"');
        return send(401, 'text/plain; charset=utf-8', 'Administrator sign-in required.');
      }
      const rows = all.all();
      if (path === '/admin') return send(200, 'text/html; charset=utf-8', dashboard(rows));
      res.setHeader('Content-Disposition', 'attachment; filename="badminton-responses.csv"');
      const lines = [['ID','Time (UTC)','Available','Name','Age','Gender'],
        ...rows.map(r => [r.id,r.created_at,r.available,r.name,r.age,r.gender])];
      return send(200, 'text/csv; charset=utf-8', '\uFEFF' + lines.map(r => r.map(csvCell).join(',')).join('\r\n'));
    }
    if (req.method === 'POST' && path === '/api/register') {
      if (limited(req, 'register', 60, 60000)) return json(429, { error: 'Please try again later.' });
      if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/json'))
        return json(415, { error: 'JSON required.' });
      if (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site']))
        return json(403, { error: 'Invalid origin.' });
      let size = 0, chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4096) return json(413, { error: 'Request too large.' });
        chunks.push(chunk);
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return json(400, { error: 'Invalid request.' }); }
      if (!body || typeof body !== 'object' || !['Yes','No'].includes(body.available))
        return json(400, { error: 'Choose Yes or No.' });
      let name = null, age = null, gender = null;
      if (body.available === 'Yes') {
        name = typeof body.name === 'string' ? body.name.trim() : '';
        age = Number(body.age);
        gender = body.gender;
        if (!name || name.length > 100 || /[\u0000-\u001f]/.test(name) ||
            !Number.isInteger(age) || age < 1 || age > 120 || !['Male','Female'].includes(gender))
          return json(400, { error: 'Enter a name, valid age and gender.' });
      }
      insert.run(new Date().toISOString(), body.available, name, age, gender);
      return json(201, { ok: true });
    }
    return json(404, { error: 'Not found.' });
  } catch (error) {
    console.error('Request failed:', error.message);
    if (!res.headersSent) return json(500, { error: 'Unable to save or load responses. Please try again.' });
    res.end();
  }
});
const port = Number(process.env.PORT || 3000);
server.listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log('Registration server listening on port ' + server.address().port);
  if (!production && !process.env.ADMIN_PASSWORD) console.log('Local admin password is stored in ' + join(dataDir, 'admin-password.txt'));
});
