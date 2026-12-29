#!/bin/bash
# Build an isolated upload directory. Runtime credentials stay on Railway.
set -euo pipefail
cd "$(dirname "$0")/.."
# Include a standalone presentation only when explicitly requested.
if (( $# )); then
  if [[ $# != 2 || "$1" != "--talk" || "$2" != *.html || ! -s "$2" || ! -f "$2" ]]; then
    echo 'Usage: bash scripts/railway-build.sh [--talk path/to/standalone.html]' >&2
    exit 2
  fi
fi
out=$(mktemp -d)
mkdir -p "$out"/{server,vendor}
node_modules/.bin/vite build --mode railway --outDir "$out/dist" --emptyOutDir
if (( $# )); then
  cp "$2" "$out/dist/talk.html"
fi
cp server/*.{js,html} "$out/server/"
# The backend imports nested engine and animation modules. Keep the same
# source allowlist as the desktop bundle, excluding all Electron code.
node --input-type=module - "$out" <<'JS'
import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { desktopFiles } from './scripts/desktop-files.mjs'
for (const path of desktopFiles) {
  if (path.startsWith('src/')) cpSync(path, join(process.argv[2], path))
}
JS
cp -R node_modules/ws "$out/vendor/"
echo '{"type":"module"}' > "$out/package.json"
cat > "$out/Dockerfile" <<'DOCKER'
FROM node:24-slim
WORKDIR /app
COPY --chown=node:node . .
RUN mv vendor node_modules
USER node
CMD ["node","server/railway.js"]
DOCKER
echo "Railway upload directory: $out"
