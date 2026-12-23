// Where the site under test is. SITE_DIR = folder of module 3 (with dist/), SITE_URL = a server
// that is already running (module 4). TARGET = m3 | m4.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TARGET = process.env.TARGET || 'm3';
export const SITE_DIR = path.resolve(process.env.SITE_DIR || path.join(here, '..', '..'));
export const DIST = path.join(SITE_DIR, 'dist');
export const PORT = Number(process.env.PORT || 4330);
export const BASE_URL = process.env.SITE_URL || `http://127.0.0.1:${PORT}`;
export const OWN_SERVER = !process.env.SITE_URL;
