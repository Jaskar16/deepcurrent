# Tests for module 3

Run from the folder above (module 3):

```
npm ci
npm run build
npm --prefix tests ci
npm run test:qa
```

Needs the Playwright browsers once: `npx playwright install` in `tests/`. The site is served on port 4330 (`PORT` changes it, `WORKERS` the number of parallel workers).

Covered, in Chromium and WebKit at phone, tablet and desktop sizes and in Firefox at the desktop size (layout shift in Chromium only, because the other two don't report it): every page loads cleanly and does not shift, first screen on small phones, links, menu, filters, slider, picture gallery (also with a real finger swipe in Chromium), forms, keyboard, reduced motion, dark colour scheme, no JavaScript and a missing or slow script, axe, HTML check, and regression tests for faults found earlier.

| Command in `tests/`  | What it measures                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `npm run lighthouse` | Lighthouse, mobile and desktop, median of 3 (`-- --final` writes `../lighthouse/final/`) |
| `npm run frames`     | Frame times of a full scroll of Home                                                     |
| `npm run video`      | A recorded walk through the site                                                         |
| `npm run states`     | Pictures of menu, hover, focus and form states against an older build (`BASE_DIR`)       |

## Module 4

The same page checks run against module 4's server, plus checks of its own for the list, the forms and the admin. Install module 4 first (`npm ci` in its folder), then from module 3:

```
npm --prefix tests run test:m4
```

The server starts in production mode behind HTTPS (a certificate made for the run with `openssl`, which comes with Git), with its own database, uploads and mail folder in a temporary place. `M4_DIR` is module 4's folder (default `../moodul4`), `ASSETS_SRC` module 2's pictures if they are not next to it. It runs in Chromium and WebKit at 375, 768, 1440 (and the first screen at 390 x 664), Firefox at 1440.

Checks made for module 3 only (filters in the page, forms without a server, built files) are skipped by name. `npm --prefix tests run test:m4 -- --project=chromium-d1440 m4-forms` runs one part. `node lib/run-m4.mjs lighthouse.mjs` and `node lib/run-m4.mjs video-m4.mjs` (in `tests/`) measure and record module 4.
