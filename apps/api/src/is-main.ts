import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Was this module started directly (`node dist/tick.js`)? Both sides are compared as real paths: on
 * the server cron runs `current/dist/tick.js` through a symlink (D-117), where Node reports the
 * resolved release path for the module but the symlink path in argv.
 */
export function isMain(moduleUrl: string, entry: string | undefined = process.argv[1]): boolean {
  if (!entry) return false;
  try {
    return realpathSync(fileURLToPath(moduleUrl)) === realpathSync(entry);
  } catch {
    return false;
  }
}
