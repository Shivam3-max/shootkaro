// Loads deploy.env from the app root, if present: non-secret settings shipped with a deploy (e.g. APP_MODE=uat).
// Variables already set by the host (hPanel) win. Imported first so every other module sees the values.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'deploy.env');
if (fs.existsSync(file)) process.loadEnvFile(file);
