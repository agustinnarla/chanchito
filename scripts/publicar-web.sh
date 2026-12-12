#!/usr/bin/env bash
# Build locally so only static files reach Vercel.
set -euo pipefail
cd "$(dirname "$0")/../apps/web"
node --env-file=.env.local --input-type=module <<'JS'
const key=process.env.VITE_SUPABASE_ANON_KEY ?? ''
const publicKey=key.startsWith('sb_publishable_') || JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url')).role==='anon'
if(!publicKey||!process.env.VITE_SUPABASE_URL?.startsWith('https://')) throw new Error('Revisá la URL y la clave pública de Supabase.')
JS
node_modules/.bin/vite build
cp vercel.json dist/vercel.json
npx --yes vercel@69.1.0 link --cwd dist --yes --project chanchito-agus --scope agustinnarlas-projects
npx --yes vercel@69.1.0 deploy --cwd dist --prod --yes --scope agustinnarlas-projects
