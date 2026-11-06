#!/usr/bin/env bash
# Smoke test for a running ear-trainer image.
#
# Usage: scripts/smoke-image.sh <base URL> <expected commit SHA>
# Example: scripts/smoke-image.sh http://127.0.0.1:8080 "$GITHUB_SHA"
#
# Checks that the app is served, that /version.json shows the expected commit,
# that app routes fall back to index.html, and that hashed assets are cacheable.
# Used by CI against a local container; steps 7 and 8 reuse it against the
# staging and production URLs.
#
# Optional: SMOKE_CURL_OPTS adds options to every curl call, for example
#   SMOKE_CURL_OPTS="--resolve ear-trainer-staging.example.com:443:192.168.1.10"
# to reach a hostname at a fixed IP regardless of DNS. Options are split on
# spaces, so values must not contain spaces.

set -euo pipefail

read -r -a curl_opts <<<"${SMOKE_CURL_OPTS:-}"

http() {
  curl "${curl_opts[@]}" "$@"
}

if [[ $# -ne 2 ]]; then
  echo "usage: $0 <base URL> <expected commit SHA>" >&2
  exit 2
fi

base="${1%/}"
expected_sha="$2"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

ok() {
  echo "ok: $*"
}

# Wait up to 30 seconds for the server to answer.
for _ in $(seq 1 30); do
  if http -fs -o /dev/null "$base/"; then
    break
  fi
  sleep 1
done

index="$(http -fsS "$base/")" || fail "GET / did not return 2xx"
grep -q '<div id="root">' <<<"$index" || fail "GET / does not contain the app's root element"
ok "GET / serves the app"

index_headers="$(http -fsSI "$base/")"
grep -qi '^cache-control: no-cache' <<<"$index_headers" || fail "GET / is missing Cache-Control: no-cache"
ok "GET / is served with Cache-Control: no-cache"

version="$(http -fsS "$base/version.json")" || fail "GET /version.json did not return 2xx"
grep -q "\"commit\":\"$expected_sha\"" <<<"$version" ||
  fail "/version.json is $version, expected commit $expected_sha"
ok "/version.json shows commit $expected_sha"

route="$(http -fsS "$base/some/app/route")" || fail "GET /some/app/route did not return 2xx"
grep -q '<div id="root">' <<<"$route" || fail "app routes don't fall back to index.html"
ok "app routes fall back to index.html"

asset="$(grep -oE '/assets/[^"]+\.js' <<<"$index" | head -n 1)"
[[ -n "$asset" ]] || fail "no /assets/*.js reference found in index.html"
asset_headers="$(http -fsSI "$base$asset")" || fail "GET $asset did not return 2xx"
grep -qi '^cache-control:.*immutable' <<<"$asset_headers" || fail "$asset is not served as immutable"
ok "$asset is served with an immutable cache header"

echo "All smoke checks passed."
