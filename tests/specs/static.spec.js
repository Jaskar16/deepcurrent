// Q14 the built pages are valid HTML and have no broken links or anchors.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIST, TARGET } from '../lib/env.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args) =>
  spawnSync(process.execPath, [path.join(root, 'node_modules', script), ...args], { cwd: root, encoding: 'utf8' });

test.skip(TARGET !== 'm3', 'built files exist for module 3 only');

test('Q14 html-validate', () => {
  mkdirSync(path.join(root, 'results'), { recursive: true });
  const config = path.join(root, 'results', 'htmlvalidate.json');
  writeFileSync(config, JSON.stringify({ root: true, extends: ['html-validate:standard'] }));
  const r = run('html-validate/bin/html-validate.mjs', ['--config', config, `${DIST.replaceAll('\\', '/')}/**/*.html`]);
  expect(r.status, r.stdout + r.stderr).toBe(0);
});

test('Q14 linkinator', () => {
  const r = run('linkinator/build/src/cli.js', [
    '.',
    '--port',
    '4339',
    '--server-root',
    DIST,
    '--recurse',
    '--check-fragments',
    '--skip',
    '^https?://(?!localhost|127\\.0\\.0\\.1)',
    '--verbosity',
    'error',
  ]);
  expect(r.status, r.stdout + r.stderr).toBe(0);
});
