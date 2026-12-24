// Module 4 under test: the real server in production mode with its own database, uploads and outbox in a temporary
// folder, and an HTTPS front before it, as a host would have (the session cookie is Secure).
// M4_DIR = the module 4 folder (installed with npm ci); ASSETS_SRC = module 2's pictures, if not next to it.
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { M4_DIR } from './env.mjs';

export const ADMIN = { email: 'admin@example.test', password: 'Test-Parool-4821' };

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

// a throwaway certificate for this run; openssl comes with Git on Windows
function certificate(dir) {
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  const args = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost'];
  const places = [
    'openssl',
    'C:/Program Files/Git/mingw64/bin/openssl.exe',
    'C:/Program Files/Git/usr/bin/openssl.exe',
  ];
  const openssl = places.find((p) => p === places.at(-1) || works(p));
  execFileSync(openssl, [...args, '-keyout', key, '-out', cert], { stdio: 'pipe' });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}
const works = (command) => {
  try {
    execFileSync(command, ['version'], { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
};

let visitor = 0;
// Every request gets its own visitor address unless the test sends one, so the rate limits (10 form posts and 5 failed
// logins in 15 minutes) only count where a test means them to.
const address = () => {
  visitor += 1;
  return `10.${(visitor >> 16) & 255}.${(visitor >> 8) & 255}.${visitor & 255}`;
};

const { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } = ADMIN;

export async function startM4({ port = 0, env: extra = {}, compress = true } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'm4-test-'));
  const appPort = await freePort();
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(appPort),
    TRUST_PROXY: '1',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    DB_FILE: path.join(dir, 'test.db'),
    UPLOADS_DIR: path.join(dir, 'uploads'),
    OUTBOX_DIR: path.join(dir, 'outbox'),
    SMTP_HOST: '',
    LIST_PAGE_SIZE: '',
    ENV_FILE: path.join(dir, 'none.env'), // the folder's own .env is never read
    ...extra,
  };
  for (const script of ['scripts/migrate.js', 'scripts/seed.js'])
    execFileSync(process.execPath, [script], { cwd: M4_DIR, env, stdio: 'pipe' });
  const log = [];
  const app = spawn(process.execPath, ['src/server.js'], {
    cwd: M4_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  app.stdout.on('data', (d) => log.push(String(d)));
  app.stderr.on('data', (d) => log.push(String(d)));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${appPort}/healthz`)).ok) break;
    } catch {
      /* not up yet */
    }
    if (i > 150) throw new Error(`module 4 did not start: ${log.join('')}`);
    await new Promise((r) => setTimeout(r, 100));
  }

  const front = https.createServer(certificate(dir), (req, res) => {
    const headers = { ...req.headers, 'x-forwarded-proto': 'https' };
    headers['x-forwarded-for'] ||= address();
    delete headers['accept-encoding'];
    const onward = http.request(
      { host: '127.0.0.1', port: appPort, path: req.url, method: req.method, headers },
      (answer) => {
        const type = String(answer.headers['content-type'] || '');
        // text is compressed, as a real host would do (it matters for the speed measurements)
        const zip =
          compress &&
          /text|javascript|json|svg|manifest/.test(type) &&
          /gzip/.test(req.headers['accept-encoding'] || '');
        if (!zip || answer.statusCode === 304) {
          res.writeHead(answer.statusCode, answer.headers);
          answer.pipe(res);
          return;
        }
        const parts = [];
        answer.on('data', (d) => parts.push(d));
        answer.on('end', () => {
          const body = gzipSync(Buffer.concat(parts));
          res.writeHead(answer.statusCode, {
            ...answer.headers,
            'content-encoding': 'gzip',
            'content-length': body.length,
          });
          res.end(body);
        });
      },
    );
    onward.on('error', () => res.writeHead(502).end());
    req.pipe(onward);
  });
  await new Promise((resolve) => front.listen(port, '127.0.0.1', resolve));

  const require = createRequire(path.join(M4_DIR, 'package.json'));
  const Database = require('better-sqlite3');
  const db = new Database(env.DB_FILE);
  return {
    origin: `https://127.0.0.1:${front.address().port}`,
    env,
    log,
    db,
    rows: (sql, ...values) => db.prepare(sql).all(...values),
    row: (sql, ...values) => db.prepare(sql).get(...values),
    run: (sql, ...values) => db.prepare(sql).run(...values),
    /** The mails written so far, decoded enough to search for text. */
    mails: () =>
      existsSync(env.OUTBOX_DIR)
        ? readdirSync(env.OUTBOX_DIR).map((f) => readable(readFileSync(path.join(env.OUTBOX_DIR, f), 'utf8')))
        : [],
    async stop() {
      db.close();
      front.closeAllConnections();
      front.close();
      app.kill();
      if (app.exitCode === null && app.signalCode === null) await new Promise((r) => app.once('exit', r));
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

// quoted-printable and base64 bodies back to text
function readable(mail) {
  const [head, ...rest] = mail.split(/\r?\n\r?\n/);
  const body = rest.join('\n\n');
  if (/Content-Transfer-Encoding: base64/i.test(head))
    return `${head}\n\n${Buffer.from(body, 'base64').toString('utf8')}`;
  const bytes = body
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return `${head}\n\n${Buffer.from(bytes, 'latin1').toString('utf8')}`;
}
