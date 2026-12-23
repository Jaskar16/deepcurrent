import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

export default defineConfig([
  globalIgnores(['dist/', 'lighthouse/', '_shots/']),
  { files: ['**/*.{js,mjs}'], plugins: { js }, extends: ['js/recommended'] },
  { files: ['src/js/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['*.config.js'], languageOptions: { globals: globals.node } },
  // the scripts run in Node, but hand small functions to a page that Playwright opened
  { files: ['tools/**/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
]);
