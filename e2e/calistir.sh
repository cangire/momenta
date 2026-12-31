#!/usr/bin/env bash
# Uçtan uca testler. Yerel Supabase açık olmalı (docs/overview.md, Testler); uzak veritabanına dokunmaz.
# E2E_BUILD=0: web paketini yeniden derlemez. E2E_CHROME: Chrome'un yolu (yoksa kurulu Chrome).
set -euo pipefail
cd "$(dirname "$0")/.."

supabase_bin="${SUPABASE_BIN:-supabase}"
deno_bin="${DENO_BIN:-npx -y deno@2}"
status=$("$supabase_bin" status -o env 2>/dev/null)
get() { sed -n "s/^$1=\"\(.*\)\"/\1/p" <<<"$status"; }
SUPABASE_URL=$(get API_URL)
publishable=$(get PUBLISHABLE_KEY)
[[ "$SUPABASE_URL" == http://127.0.0.1:* ]] || { echo "Yerel Supabase açık değil"; exit 1; }
export SUPABASE_URL

if [[ "${E2E_BUILD:-1}" == 1 ]]; then
  (cd apps/mobile && CI=1 EXPO_PUBLIC_SUPABASE_URL="$SUPABASE_URL" EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$publishable" \
    npx expo export --platform web --output-dir dist)
fi

docker exec -i supabase_db_momenta psql -U postgres -v ON_ERROR_STOP=1 -q <e2e/seed.sql

# Yorum fonksiyonu: yalnızca bu bilgisayara bağlanabilir, dış servislere istek atamaz (metin denetimi atlanır).
SUPABASE_SERVICE_ROLE_KEY=$(get SERVICE_ROLE_KEY) DENO_SERVE_ADDRESS=tcp:127.0.0.1:54390 \
  $deno_bin run --config supabase/tests/deno.json --allow-env --allow-net=127.0.0.1 supabase/functions/community/index.ts &
server=$!
trap 'kill $server 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -s -o /dev/null http://127.0.0.1:54390 && break; sleep 1; done

# Oturumsuz ziyaretçi testleri, dolu tablolara karşı.
SUPABASE_ANON_KEY=$(get ANON_KEY) PRIVATE_LIST_ID=80000000-0000-4000-8000-000000000002 \
  $deno_bin test --config supabase/tests/deno.json --allow-env --allow-net=127.0.0.1 supabase/tests/smoke_test.ts

node --test --test-reporter=spec e2e/davranis.test.mjs
