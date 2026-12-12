// Local administrator command. Never import into the web app.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
const [action, email] = process.argv.slice(2)
const origin = 'https://chanchito-agus.vercel.app'
const type = action === 'invitar' ? 'invite' : action === 'recuperar' ? 'recovery' : null
if (!type || !email || !/^\S+@\S+\.\S+$/.test(email)) {
  console.error('Uso: node supabase/acceso.mjs invitar|recuperar email')
  process.exit(1)
}
const ref = readFileSync(new URL('.temp/project-ref', import.meta.url), 'utf8').trim()
if (!/^[a-z0-9]{20}$/.test(ref)) throw new Error('Revisá el proyecto vinculado con Supabase.')
const cli = fileURLToPath(new URL('node_modules/.bin/supabase', import.meta.url))
function readKey() {
  const raw = execFileSync(
    cli,
    ['projects', 'api-keys', '--project-ref', ref, '--output', 'json', '--reveal'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  )
  const data = JSON.parse(raw)
  const keys = Array.isArray(data) ? data : data.api_keys
  return (
    keys.find((item) => item.name === 'service_role')?.api_key ??
    keys.find((item) => item.type === 'secret')?.api_key
  )
}
let key
try {
  key = readKey()
} catch {
  console.error('Revisá tu sesión de administrador en Supabase CLI.')
  process.exit(1)
}
if (!key) throw new Error('No se encontró una clave de administración.')
const client = createClient('https://' + ref + '.supabase.co', key, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const result = await client.auth.admin.generateLink({ type, email })
if (result.error) {
  console.error('No se pudo crear el enlace.', result.error.code ?? result.error.status)
  process.exit(1)
}
const link = new URL('/clave', origin)
link.hash = new URLSearchParams({
  type,
  token_hash: result.data.properties.hashed_token,
}).toString()
console.log(
  'Enlace privado de un solo uso para ' + email + '. Compartilo únicamente con esa persona.',
)
console.log(link.href)
