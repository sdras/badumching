#!/bin/sh
# Builds the AppLoad app into remarkable/dist/badumching. Needs Node, and either Qt 6's `rcc` or `uvx`.
set -eu
cd "$(dirname "$0")"
APP=dist/badumching
BUN=1.4.5

rm -rf "$APP"
mkdir -p "$APP/backend"
cp manifest.json icon.png "$APP/"

if command -v bun >/dev/null 2>&1; then bun=bun; else bun="npx --yes bun@$BUN"; fi
# No .env or bunfig is read at run time: the app's settings are in its own config file.
$bun build --compile --minify --target=bun-linux-arm64 \
  --no-compile-autoload-dotenv --no-compile-autoload-bunfig \
  backend/main.ts --outfile "$APP/backend/entry"

# Fonts and QML, in the format AppLoad loads. Zlib, because not every Qt is built with zstd.
if command -v rcc >/dev/null 2>&1; then rcc=rcc
elif command -v uvx >/dev/null 2>&1; then rcc="uvx --quiet --from pyside6-essentials pyside6-rcc"
else echo "Needs Qt 6's rcc (brew install qt), or uv (brew install uv)." >&2; exit 1
fi
$rcc --binary --compress-algo zlib -o "$APP/resources.rcc" application.qrc

echo "Built remarkable/$APP"
