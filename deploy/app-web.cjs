/**
 * cPanel "Setup Node.js App" startup file for kummie.eu (task D4, D-117).
 * Application root: /storage/kummieeu/apps/web · startup file: app.js (this file, copied as app.js).
 * The real build lives in releases/<commit>; `current` points at the active one, so a deploy or a
 * rollback is one symlink switch. Variables come from `.env` next to this file (never in git).
 */
const { existsSync } = require("node:fs");
const { join } = require("node:path");

const env = join(__dirname, ".env");
if (existsSync(env)) process.loadEnvFile(env);
process.env.NODE_ENV = "production";
require(join(__dirname, "current", "apps", "web", "server.js"));
