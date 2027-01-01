#!/usr/bin/env bash
# Runs the two bugs on AI Connect's newest main, and the first one on the branch with the fix. Needs Node.js 26.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="$(mktemp -d)"

fetch() {
  git clone -q --depth 1 --branch "$2" "$1" "$work/$3"
  cd "$work/$3"
  { npm ci --ignore-scripts && npm run build; } > "$work/install.log" 2>&1 || { cat "$work/install.log"; exit 1; }
}

node --version

fetch https://github.com/tensorpass/aiconnect main main
echo "AI Connect main at $(git rev-parse --short HEAD)"
cp "$here/signIn.mjs" .
cp "$here/signInExpired.test.ts" packages/react/src/
echo
echo "1. A guest signs in and orders. Main:"
node signIn.mjs
echo
echo "2. A question asked as the OpenRouter key expires. Main:"
node --test packages/react/src/signInExpired.test.ts | sed -n '1,2p' || true

fetch https://github.com/xmasdev/aiconnect fix/login-change-new-mcp-session fix
echo
echo "1. A guest signs in and orders. With the fix, at $(git rev-parse --short HEAD):"
cp "$here/signIn.mjs" .
node signIn.mjs
