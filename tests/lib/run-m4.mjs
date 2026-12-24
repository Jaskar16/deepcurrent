// Runs the suite, or one of the tools, against module 4: node lib/run-m4.mjs [tool.mjs] [arguments]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [first, ...rest] = process.argv.slice(2);
const args = first?.endsWith('.mjs')
  ? [path.join(root, 'tools', first), ...rest]
  : [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', ...process.argv.slice(2)];
const run = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: { ...process.env, TARGET: 'm4' } });
process.exitCode = run.status ?? 1;
