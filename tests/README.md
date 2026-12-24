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
