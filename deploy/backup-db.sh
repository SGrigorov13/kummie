#!/usr/bin/env bash
# Nightly database copy (task D4, D-117). cPanel cron, output only on errors:
#   30 3 * * * bash $HOME/apps/deploy/backup-db.sh > /dev/null
# Writes ~/backups/kummie-YYYY-MM-DD.dump (pg_dump custom format), keeps 30 days.
# The copy off the server is pulled by .github/workflows/backup.yml (encrypted).
set -euo pipefail

DIR="$HOME/backups"
mkdir -p "$DIR"
chmod 700 "$DIR"
# DATABASE_URL from the API's .env (the only place the password lives).
DATABASE_URL="$(grep -E '^DATABASE_URL=' "$HOME/apps/api/.env" | head -n 1 | cut -d= -f2-)"
FILE="$DIR/kummie-$(date +%F).dump"
pg_dump --format=custom --no-owner --file="$FILE.part" "$DATABASE_URL"
mv "$FILE.part" "$FILE"
chmod 600 "$FILE"
ln -sfn "$FILE" "$DIR/latest.dump"
find "$DIR" -name 'kummie-*.dump' -mtime +30 -delete
