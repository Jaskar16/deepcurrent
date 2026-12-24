// Where the site under test is. TARGET = m3 (module 3's static build) | m4 (module 4's server). SITE_DIR = folder of
// module 3 (with dist/), M4_DIR = folder of module 4, SITE_URL = a server that is already running.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TARGET = process.env.TARGET || 'm3';
export const SITE_DIR = path.resolve(process.env.SITE_DIR || path.join(here, '..', '..'));
export const DIST = path.join(SITE_DIR, 'dist');
export const PORT = Number(process.env.PORT || 4330);
export const M4_DIR = path.resolve(process.env.M4_DIR || path.join(SITE_DIR, '..', 'moodul4'));
// module 4 runs in production mode behind HTTPS (lib/m4.mjs)
export const BASE_URL = process.env.SITE_URL || `${TARGET === 'm4' ? 'https' : 'http'}://127.0.0.1:${PORT}`;
export const OWN_SERVER = !process.env.SITE_URL;
