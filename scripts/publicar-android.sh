#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
supabase="$PWD/supabase/node_modules/.bin/supabase"
if [[ $(cat supabase/.temp/project-ref) != bmcutvzmcsonccqodewo ]]; then
  echo 'El proyecto enlazado no coincide con Chanchito.' >&2
  exit 1
fi
if ! "$supabase" projects list >/dev/null; then
  "$supabase" login
fi
(
  cd apps/mobile
  npx --yes eas-cli@latest project:info || {
    npx --yes eas-cli@latest login
    npx --yes eas-cli@latest project:info
  }
)
preview=$( "$supabase" db push --linked --skip-vault --dry-run 2>&1 ) || {
  printf '%s\n' "$preview" >&2
  exit 1
}
printf '%s\n' "$preview"
if grep -Eo '[0-9]{14}_[[:alnum:]_-]+\.sql' <<<"$preview" | grep -vFx '20261212170000_monthly_rules.sql'; then
  echo 'Hay otras migraciones pendientes. No se aplicaron cambios.' >&2
  exit 1
fi
"$supabase" db push --linked --skip-vault
cd apps/mobile
npx --yes eas-cli@latest build --platform android --profile preview --wait
