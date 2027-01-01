/**
 * cPanel "Setup Node.js App" startup file for api.kummie.eu (task D4, D-117).
 * Application root: /storage/kummieeu/apps/api · startup file: app.js (this file, copied as app.js).
 * The bundle lives in releases/<commit>; `current` points at the active one. The API reads `.env`
 * from this folder (its working directory), so cron and migrations use the same settings.
 */
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");

process.env.NODE_ENV = "production";
import(pathToFileURL(join(__dirname, "current", "dist", "server.js")).href).catch((error) => {
  console.error(error);
  process.exit(1);
});
