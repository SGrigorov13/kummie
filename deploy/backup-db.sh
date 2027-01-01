#!/usr/bin/env bash
# Nightly database copy (task D4, D-117, D-130). cPanel cron, output only on errors:
#   30 3 * * * bash $HOME/apps/deploy/backup-db.sh > /dev/null
# 1. Writes ~/backups/kummie-YYYY-MM-DD.dump (pg_dump custom format).
# 2. Encrypts it here and sends it straight to the Hetzner Storage Box in Germany, so personal data
#    never passes through GitHub. Both places keep 30 days.
# Settings in ~/.kummie-backup.env (chmod 600, never in the repo): STORAGE_BOX=user@host and
# BACKUP_PASSPHRASE=… ; the key is ~/.ssh/kummie_backup. Restore steps: docs/hosting/deploy.md.
set -euo pipefail

DIR="$HOME/backups"
SETTINGS="$HOME/.kummie-backup.env"
mkdir -p "$DIR"
chmod 700 "$DIR"
setting() { { grep -E "^$1=" "$2" || true; } | head -n 1 | cut -d= -f2-; }

# DATABASE_URL from the API's .env (the only place the password lives).
DATABASE_URL="$(setting DATABASE_URL "$HOME/apps/api/.env")"
NAME="kummie-$(date +%F).dump"
FILE="$DIR/$NAME"
pg_dump --format=custom --no-owner --file="$FILE.part" "$DATABASE_URL"
mv "$FILE.part" "$FILE"
chmod 600 "$FILE"
ln -sfn "$FILE" "$DIR/latest.dump"
find "$DIR" -name 'kummie-*.dump' -mtime +30 -delete

if [ ! -f "$SETTINGS" ]; then
  echo "The copy is only on this server: $SETTINGS is missing (docs/hosting/deploy.md)" >&2
  exit 1
fi
STORAGE_BOX="$(setting STORAGE_BOX "$SETTINGS")"
BACKUP_PASSPHRASE="$(setting BACKUP_PASSPHRASE "$SETTINGS")"
if [ -z "$STORAGE_BOX" ] || [ -z "$BACKUP_PASSPHRASE" ]; then
  echo "STORAGE_BOX or BACKUP_PASSPHRASE is empty in $SETTINGS" >&2
  exit 1
fi

ENCRYPTED="$DIR/$NAME.gpg"
trap 'rm -f "$ENCRYPTED"' EXIT
gpg --quiet --batch --yes --pinentry-mode loopback --passphrase-fd 3 --symmetric \
  --cipher-algo AES256 -o "$ENCRYPTED" "$FILE" 3<<<"$BACKUP_PASSPHRASE"

# Any failed line stops the batch; a leading "-" lets a line fail (nothing to delete, folder exists).
# Old copies go last, only after the new one has arrived.
{
  echo "-mkdir kummie-db"
  echo "put \"$ENCRYPTED\" kummie-db/$NAME.gpg.part"
  echo "-rm kummie-db/$NAME.gpg"
  echo "rename kummie-db/$NAME.gpg.part kummie-db/$NAME.gpg"
  for age in $(seq 31 60); do
    echo "-rm kummie-db/kummie-$(date -d "$age days ago" +%F).dump.gpg"
  done
} | sftp -q -b - -P 23 -i "$HOME/.ssh/kummie_backup" -o BatchMode=yes -o StrictHostKeyChecking=yes \
  "$STORAGE_BOX" > /dev/null 2> "$DIR/sftp.log" || {
  echo "The copy did not reach the Storage Box:" >&2
  cat "$DIR/sftp.log" >&2
  exit 1
}
