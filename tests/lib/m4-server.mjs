// Module 4 on PORT for the shared checks (started by playwright.config.mjs when TARGET is m4).
import { PORT } from './env.mjs';
import { startM4 } from './m4.mjs';

await startM4({ port: PORT });
