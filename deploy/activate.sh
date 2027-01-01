#!/usr/bin/env bash
# Runs on the server at the end of a deploy (task D4, D-117). Called by .github/workflows/deploy.yml:
#   bash ~/apps/deploy/activate.sh <release-id>
# 1. migrates the database with the new API release, 2. switches `current` for API and web,
# 3. restarts both Node apps, 4. keeps the last 3 releases (older ones are deleted).
# A failed migration stops here: `current` still points at the old release, the site keeps working.
set -euo pipefail

RELEASE="$1"
APPS="$HOME/apps"
NODE_BIN="${NODE_BIN:-/opt/alt/alt-nodejs24/root/usr/bin/node}"

for app in api web; do
  test -d "$APPS/$app/releases/$RELEASE" || { echo "missing release $app/$RELEASE" >&2; exit 1; }
done

# The API reads .env from its app root; migrations run from there too.
cd "$APPS/api"
MIGRATIONS_DIR="releases/$RELEASE/drizzle" "$NODE_BIN" "releases/$RELEASE/dist/migrate.js"
# Prepared articles and groups arrive in the admin as drafts (D11). Never publishes, never touches what
# staff edited; a failure here must not stop the deploy.
CONTENT_DIR="releases/$RELEASE/content" "$NODE_BIN" "releases/$RELEASE/dist/content.js" ||
  echo "WARNING: prepared content was not loaded" >&2

for app in api web; do
  cd "$APPS/$app"
  cp "$APPS/deploy/app-$app.cjs" app.js
  ln -sfn "releases/$RELEASE" current.next && mv -T current.next current
  mkdir -p tmp && touch tmp/restart.txt
  # Keep the 3 newest releases.
  ls -1dt releases/*/ | tail -n +4 | xargs -r rm -rf
done

echo "KUMMIE release $RELEASE is live (behind the password while SITE_PASSWORD is set)."
