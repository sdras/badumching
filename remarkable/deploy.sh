#!/bin/sh
# Builds, copies the app to the tablet and writes its config.
#   remarkable/deploy.sh you@example.com [tablet address]
# The Supabase address and publishable key come from .env.local (or .env), as in the web app.
set -eu
cd "$(dirname "$0")"
EMAIL=${1:-}
HOST=root@${2:-10.11.99.1}
APPS=/home/root/xovi/exthome/appload
DATA=/home/root/.local/share/badumching

case $EMAIL in
  *[!A-Za-z0-9@._%+-]* | '') echo "Usage: remarkable/deploy.sh you@example.com [tablet address]" >&2; exit 1 ;;
  *@*) ;;
  *) echo "Usage: remarkable/deploy.sh you@example.com [tablet address]" >&2; exit 1 ;;
esac

# Email, time zone and the two public Supabase values, as the JSON files.ts reads.
CONFIG=$(node - "$EMAIL" <<'JS'
const { existsSync, readFileSync } = require('node:fs')
const { parseEnv } = require('node:util')
// Later files win, the way Vite reads them.
const env = Object.assign({}, ...['../.env', '../.env.local'].filter(existsSync).map((f) => parseEnv(readFileSync(f, 'utf8'))))
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  console.error('VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are not set in .env.local.')
  process.exit(1)
}
console.log(JSON.stringify({ url, key, email: process.argv[2], timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }))
JS
)

sh ./build.sh

ssh "$HOST" "test -d $APPS" || { echo "AppLoad isn't on that tablet (no $APPS), or it can't be reached." >&2; exit 1; }
# Copied beside the old one and swapped in, so a cable pulled halfway leaves the old app working.
ssh "$HOST" "rm -rf $APPS/.badumching.new && mkdir -p $APPS/.badumching.new"
tar -C dist/badumching -cf - . | ssh "$HOST" "tar -C $APPS/.badumching.new -xf - && chmod +x $APPS/.badumching.new/backend/entry"
ssh "$HOST" "rm -rf $APPS/badumching && mv $APPS/.badumching.new $APPS/badumching"
printf '%s\n' "$CONFIG" | ssh "$HOST" "umask 077 && mkdir -p $DATA && cat > $DATA/config.json"

echo "Installed. Checking the tablet:"
ssh "$HOST" "$APPS/badumching/backend/entry --check" || true
echo "In AppLoad, tap Reload, then badumching."
