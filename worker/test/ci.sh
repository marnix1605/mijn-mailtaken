#!/usr/bin/env bash
# Alle tests na elkaar, zoals GitHub ze draait bij elke pull request (.github/workflows/tests.yml).
# Elke browsertest krijgt een lokale server op een lege databank. In GitHub (CI=true) maakt dit script
# zelf een .dev.vars met testwaarden; lokaal gebruikt het je eigen .dev.vars. Er gaat niets naar buiten.
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_SEND_METRICS=false
LOG=/tmp/ci-dev.log PIDF=/tmp/ci-dev.pid
stop() {
  [ -f "$PIDF" ] || return 0
  kill -- -"$(cat "$PIDF")" 2>/dev/null || kill "$(cat "$PIDF")" 2>/dev/null || true
  rm -f "$PIDF"
  for i in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:8787/ || return 0; sleep 0.25; done
}
start() {
  stop; rm -rf .wrangler
  setsid ./node_modules/.bin/wrangler dev --port 8787 --ip 127.0.0.1 --test-scheduled > "$LOG" 2>&1 &
  echo $! > "$PIDF"
  for i in $(seq 1 120); do curl -s -o /dev/null http://127.0.0.1:8787/ && return 0; sleep 1; done
  echo "De lokale server startte niet:"; tail -30 "$LOG"; return 1
}
trap stop EXIT
step() { echo; echo "=== $*"; }
# een willekeurig P-256-sleutelpaar, enkel voor de test
keys() { node -e '
const c=require("crypto");const {privateKey}=c.generateKeyPairSync("ec",{namedCurve:"prime256v1"});
const j=privateKey.export({format:"jwk"});const raw=Buffer.concat([Buffer.from([4]),Buffer.from(j.x,"base64url"),Buffer.from(j.y,"base64url")]);
console.log(process.argv[1]==="jwk"?`VAPID_PUBLIC_KEY=${raw.toString("base64url")}\nVAPID_PRIVATE_JWK=${JSON.stringify(j)}`:`VAPID_PUBLIC=${raw.toString("base64url")}\nVAPID_PRIVATE=${j.d}`)' "$1"; }

step "Regels (sortering)"
npm test --if-present

if [ "${CI:-}" = true ]; then
  cat > .dev.vars <<'VARS'
OWNER_KEY=local-owner-key-1234567890
ALLOW_HTTP=1
GOOGLE_CLIENT_ID=g-id
GOOGLE_CLIENT_SECRET=g-secret
GOOGLE_AUTH_URL=http://127.0.0.1:8799/google/auth
GOOGLE_TOKEN_URL=http://127.0.0.1:8799/google/token
GOOGLE_API_URL=http://127.0.0.1:8799/gmail
MS_CLIENT_ID=m-id
MS_CLIENT_SECRET=m-secret
MS_AUTH_URL=http://127.0.0.1:8799/ms/auth
MS_TOKEN_URL=http://127.0.0.1:8799/ms/token
MS_API_URL=http://127.0.0.1:8799/graph
VARS
fi
step "In een browser (test/e2e.cjs), met Google en Microsoft nagebootst op deze pc"
start; node test/e2e.cjs
