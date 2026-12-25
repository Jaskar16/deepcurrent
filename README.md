# Module 3: DeepCurrent front-end

The website of DeepCurrent, an invented deep-sea research centre: Home, a list of expeditions with filters, six detail pages, a contact page, a page for registration and donations, and a 404 page. The text is in Estonian. It is a practice exam project: the forms check what you type and show the success message, but nothing is sent or saved. That needs JavaScript: without JavaScript the browser sends a valid form to the page's own address, where a plain file server ignores or refuses it. Module 4 is the version that saves.

**Live:** https://jaskar16.github.io/deepcurrent/ · **Code:** https://github.com/Jaskar16/deepcurrent

It is plain HTML, SCSS and JavaScript, built with Vite. There is no framework. The one runtime library is three.js, which draws the moving dots.

## Start it

You need Node.js 24 (22.18 is the minimum; tested with 24.12). In this folder:

```
npm ci
npm run build
npm run preview
```

Then open http://localhost:4173/. Opening `dist/index.html` with a double click does not work, because the pages use addresses that start with `/`.

| Command | What it does |
|---|---|
| `npm run dev` | Development server; the page reloads when you save a file |
| `npm run build` | Builds the finished site into `dist/` |
| `npm run build:pages` | The same build for GitHub Pages, where the site is in the folder `/deepcurrent/` |
| `npm run preview` | Shows `dist/` at http://localhost:4173/ |
| `npm run lint` | ESLint for the scripts, Stylelint for the styles |
| `npm run format` | Prettier: formats scripts, styles and config files |
| `npm run format:check` | The same check without changing anything |

## Folder map

| Path | What is in it |
|---|---|
| `index.html`, `404.html` | Home and the "page not found" page |
| `ekspeditsioonid/index.html` | The list of expeditions |
| `kontakt/index.html`, `registreerimine/index.html` | Contact form; registration and donation forms |
| `src/pages/expedition.html` | One template for all detail pages. The build writes `ekspeditsioonid/<name>/index.html` from it: never edit those copies |
| `src/partials/` | Pieces used on several pages: header, footer, card, list row, picture, depth gauge |
| `src/data/expeditions.json` | The six expeditions: names, dates, prices, depths, texts |
| `src/data/alt-tekstid.json` | Alt texts of the pictures |
| `src/content/APPROVAL.json` | Whether the texts and the logo are cleared; the build prints a reminder while one is `false` |
| `src/styles/main.scss` | All styles, in the order of the page, small screens first |
| `src/styles/_tokens.scss` | Brand colours |
| `src/js/` | Scripts, see below |
| `src/shapes/` | The seahorse and the logo as SVG; the dots take their places from these |
| `public/` | Files copied as they are: pictures, fonts, logo, icons |
| `tools/` | Helper scripts. `copy-check.mjs` compares the texts of the built site with the approved texts (`wording-list.mjs` reads one of the two files); those text files are not in this folder, so it can't run from here. `hero-still.mjs` renders the still pictures of the dots; it needs Playwright and sharp, which are not installed here |
| `lighthouse/` | Lighthouse reports |
| `vite.config.js` | The build: reads the data, prepares dates, prices and filter groups, makes the detail pages, adds the base path |
| `.github/workflows/pages.yml` | Builds the site and puts it on GitHub Pages when `main` is pushed |
| `eslint.config.js`, `stylelint.config.js`, `.prettierrc.json` | Rules for the code checks |

### Scripts in `src/js/`

| File | What it does |
|---|---|
| `main.js` | Starts everything; menu, slider on Home, depth gauge, header bar |
| `filters.js`, `glide.js` | Filters and sorting on the list; the rows glide to their new places |
| `carousel.js`, `scroll-stop.js` | Pictures on a detail page; tells the carousel and the slider when the scrolling has ended |
| `forms.js`, `roll.js`, `ring.js` | Form checks and messages; the rolling total; the ring behind the success message |
| `depth.js`, `sink.js` | The five ocean zones; the pins that sink to an expedition's depth |
| `hero-dots.js`, `hero-shapes.js` | The dots on Home; their three shapes |
| `dot-seahorse.js`, `dots-gl.js`, `dot-palette.js` | The seahorse in the donation block and on the 404 page; what both dot effects share; their colours |
| `motion.js`, `sway.js` | The pause switch for all long movements; the mascot's sway |
| `sound-toggle.js`, `sound.js` | The sound switch; the ocean noise |

## Where to change what

| To change | Go to |
|---|---|
| An expedition, or add one | `src/data/expeditions.json`; its page, card, row and filter counts follow. Pictures go to `public/images/` in the sizes `src/partials/picture.hbs` lists, with a line in `src/data/alt-tekstid.json`. Written by hand, so check them too: the three expedition links in the footer (`src/partials/footer.hbs`), "kolm uut ekspeditsiooni" on Home (`index.html`) and the slider lines (`SLIDE_TEXT` in `vite.config.js`) |
| Menu, footer | `src/partials/header.hbs`, `src/partials/footer.hbs` |
| Text on a page | That page's `.html` file; slider lines are in `vite.config.js` |
| Error and success messages of the forms | `src/js/forms.js` |
| Colours | `src/styles/_tokens.scss`; type sizes and spacing are at the top of `main.scss` |
| Ocean zones | `src/js/depth.js` |

## How the main effects work

- **Submarine, seahorse, logo (Home).** Every dot knows its place in all three shapes. A small program on the graphics card (a shader) mixes the places, and the scroll position decides how far. The script loads after the page, so it does not slow the first view. Until then, or if the browser cannot do it, a still picture is shown.
- **Photo that grows from the list into the detail page.** The browser's own view transition between two pages. `src/partials/photo-head.hbs` names the one photo that travels.
- **Rows that glide.** The list changes at once; then each row is drawn at its old place and moves to the new one.
- **Sound.** Off until you click the switch. The noise is calculated in the browser; there is no sound file.
- **Less motion.** If the system asks for reduced motion, the pages stand still. The pause button stops the long movements.
- **No JavaScript.** All content is in the HTML: the menu, the full list and the pictures work, and the browser checks the forms. If the main script fails to load, the page goes back to this state.

For testing, `/?freeze` shows one still frame of the dots, and `/?hero-slow` makes the effect behave as on a slow computer.

## The site on GitHub Pages

There the site is not at the root of the server but in a folder, so every address needs `/deepcurrent/` in front. That is Vite's `base` setting; its default is `/`. Vite adds it to pictures, fonts, styles and scripts, and `basePath()` in `vite.config.js` adds it to page links, form targets, the photo transition's script and the web manifest. `npm run build` leaves it at `/`.

The GitHub repository holds this module's own history, taken out of the exam repository, so its commit numbers differ from the ones in the documents and the Lighthouse summary (the final site code `df298de` is `692e2b3` there). The working Lighthouse reports and an internal work log were left out.

## Licences

- Fonts Sora and Hanken Grotesk: SIL Open Font License 1.1, texts in `public/fonts/`.
- three.js: MIT. The build and check tools in `package.json` are open source and are not part of the finished site.
- The photo-like pictures and the mascot were generated with AI; the logo started from an AI-made concept and was redrawn as vector. The code and the texts were written by Claude agents; the practice exam allowed AI. `AI-USAGE.md` in the hand-in zip (beside this file) says who made what and with which tools.
