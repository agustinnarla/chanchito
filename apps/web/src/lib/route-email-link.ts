// Supabase's default email links may redirect to the site's root. Route them
// before the SDK consumes and clears the fragment.
const fragment = new URLSearchParams(window.location.hash.slice(1))
if (fragment.has('access_token') && ['invite', 'recovery'].includes(fragment.get('type') ?? '')) {
  window.history.replaceState(null, '', '/clave' + window.location.hash)
}
