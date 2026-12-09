#!/usr/bin/env bash
# Smoke test for a running Great Ear image.
#
# Usage: scripts/smoke-image.sh <base URL> <expected commit SHA>
# Example: scripts/smoke-image.sh http://127.0.0.1:8080 "$GITHUB_SHA"
#
# Checks that the app is served, that /version.json shows the expected commit,
# that /release.json is served (by images new enough to have it), that app
# routes fall back to index.html, and that hashed assets are cacheable.
# Used by CI against a local container. Deployments use a copy of their own
# against the staging and production sites.
#
# Optional: SMOKE_CURL_OPTS adds options to every curl call, for example
#   SMOKE_CURL_OPTS="--resolve ear-trainer-staging.example.com:443:192.168.1.10"
# to reach a hostname at a fixed IP regardless of DNS. Options are split on
# spaces, so values must not contain spaces.

set -euo pipefail

read -r -a curl_opts <<<"${SMOKE_CURL_OPTS:-}"

# Every request gives up after 15 seconds, and after 5 if it can't connect.
# Without limits, a connection where packets are silently dropped hangs for
# minutes per request, and the job is killed without saying why.
http() {
  curl --connect-timeout 5 --max-time 15 "${curl_opts[@]}" "$@"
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

# Wait up to 60 seconds in total for the server to answer, for example while
# a container is starting. If it never does, the first check below reports
# curl's error.
deadline=$((SECONDS + 60))
until http -fs -o /dev/null "$base/"; do
  if ((SECONDS >= deadline)); then
    echo "no answer from $base/ within 60 seconds" >&2
    break
  fi
  sleep 2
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

# Images that record a build date also serve /release.json. Older ones,
# which a rollback can deploy, have neither.
if grep -q '"built":' <<<"$version"; then
  release="$(http -fsS "$base/release.json")" || fail "GET /release.json did not return 2xx"
  grep -q '"release":' <<<"$release" || fail "/release.json is $release, expected a release field"
  ok "/release.json is $release"
else
  ok "/release.json not checked: this image predates it"
fi

route="$(http -fsS "$base/some/app/route")" || fail "GET /some/app/route did not return 2xx"
grep -q '<div id="root">' <<<"$route" || fail "app routes don't fall back to index.html"
ok "app routes fall back to index.html"

asset="$(grep -oE '/assets/[^"]+\.js' <<<"$index" | head -n 1)"
[[ -n "$asset" ]] || fail "no /assets/*.js reference found in index.html"
asset_headers="$(http -fsSI "$base$asset")" || fail "GET $asset did not return 2xx"
grep -qi '^cache-control:.*immutable' <<<"$asset_headers" || fail "$asset is not served as immutable"
ok "$asset is served with an immutable cache header"

echo "All smoke checks passed."
