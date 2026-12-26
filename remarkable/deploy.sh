#!/bin/bash
# First install: ./remarkable/deploy.sh you@example.com [tablet address]
# App only:     ./remarkable/deploy.sh --update [tablet address]
set -euo pipefail
set +x
cd "$(dirname "$0")"
umask 077

usage() {
    echo "Usage: remarkable/deploy.sh you@example.com|--update [tablet address]" >&2
    exit 2
}
[ "$#" -ge 1 ] && [ "$#" -le 2 ] || usage
case "$1" in
    --update) mode=update ;;
    *[!A-Za-z0-9@._%+-]* | *@*@* | @* | *@) usage ;;
    *@*) mode=install ;;
    *) usage ;;
esac
host=${2:-10.11.99.1}
case "$host" in *[!a-zA-Z0-9.:-]*|-*) usage ;; esac

if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22 ? 1 : 0)' ||
    [ ! -d ../node_modules/@supabase/supabase-js ]; then
    echo "Install Node.js 22 or newer, then run npm ci from the badumching repository." >&2
    exit 1
fi

stage=$(mktemp -d "${TMPDIR:-/tmp}/badumching.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
files=(new/backend/entry new/manifest.json new/icon.png new/resources.rcc)

if [ "$mode" = install ]; then
    # Keep config out of the app, dist and backups. Only the first install needs it.
    node - "$1" > "$stage/config.json" <<'JS'
const { existsSync, readFileSync } = require('node:fs')
const { parseEnv } = require('node:util')
const env = Object.assign({}, ...['../.env', '../.env.local']
  .filter(existsSync).map(file => parseEnv(readFileSync(file, 'utf8'))))
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
function publicKey(value) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true
  try {
    return JSON.parse(Buffer.from(value.split('.')[1], 'base64url')).role === 'anon'
  } catch { return false }
}
const endpoint = url && URL.canParse(url) ? new URL(url) : null
if (endpoint?.protocol !== 'https:' || endpoint.username || endpoint.password || !publicKey(key)) {
  console.error('Set VITE_SUPABASE_URL (HTTPS) and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local. Use a publishable or legacy anon key.')
  process.exit(1)
}
console.log(JSON.stringify({ url, key, email: process.argv[2], timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }))
JS
    files+=(config.json)
fi

echo "Close badumching on the Paper Pro and keep it connected until the update finishes."
./build.sh
mkdir -p "$stage/new/backend"
for file in backend/entry manifest.json icon.png resources.rcc; do
    cp "dist/badumching/$file" "$stage/new/$file"
done
(
    cd "$stage"
    if command -v shasum >/dev/null; then
        shasum -a 256 "${files[@]}" > SHA256SUMS
    else
        sha256sum "${files[@]}" > SHA256SUMS
    fi
    COPYFILE_DISABLE=1 tar -czf payload.tar.gz SHA256SUMS "${files[@]}"
)

# The command only contains the mode and the checked-in script. Send the files on stdin.
remote=$(cat install-on-tablet.sh)
if ! ssh -T -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=7 "root@$host" \
    "mode=$mode
$remote" < "$stage/payload.tar.gz"; then
    echo "Install failed. Check the message above and see remarkable/README.md for connection help." >&2
    exit 1
fi
echo "Installed. In AppLoad, tap Reload and open badumching."
if [ "$mode" = install ]; then
    echo "Sign in with an email code or run remarkable/Sign-in-to-badumching.command $host for a magic link."
fi
