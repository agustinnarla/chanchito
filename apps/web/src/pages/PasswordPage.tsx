import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { Panel } from '@/components/Panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase'

export function PasswordPage({ change = false }: { change?: boolean }) {
  const { session, loading } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [link] = useState(() => new URLSearchParams(location.hash.slice(1)))
  const token = link.get('token_hash')
  const type = link.get('type')
  const manual = !!token && (type === 'invite' || type === 'recovery')
  const [verified, setVerified] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState(false)
  const expired = invalid || (change && !manual && (!session || link.has('error')))
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const fields = new FormData(event.currentTarget)
    setError('')
    setPending(true)
    try {
      if (!change) {
        const email = String(fields.get('email')).trim()
        const result = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + '/clave',
        })
        if (result.error) throw result.error
        setSent(true)
        return
      }
      const password = String(fields.get('password'))
      if (password !== fields.get('confirm')) {
        setError('Las contraseñas no coinciden.')
        return
      }
      let owner = verified ?? session?.user.id
      if (manual && !verified) {
        const result = await supabase.auth.verifyOtp({ token_hash: token, type })
        if (result.error || !result.data.session) {
          setInvalid(true)
          return
        }
        owner = result.data.session.user.id
        setVerified(owner)
        void navigate('/clave', { replace: true })
      }
      const current = await supabase.auth.getSession()
      if (!owner || current.data.session?.user.id !== owner) {
        setInvalid(true)
        return
      }
      const result = await supabase.auth.updateUser({ password })
      if (result.error) {
        setError('No pudimos guardar la contraseña. Probá una distinta o pedí otro enlace.')
        return
      }
      void navigate('/', { replace: true })
    } catch {
      setError(
        'No pudimos completar la solicitud. Probá de nuevo o pedile un enlace al administrador.',
      )
    } finally {
      setPending(false)
    }
  }
  if (loading) return <p role="status">Cargando…</p>
  return (
    <main className="grid min-h-svh place-items-center p-4">
      <Panel className="w-full max-w-md space-y-5">
        <img src="/brand/chanchito-grande.webp" alt="Chanchito" className="size-16" />
        <h1 className="text-2xl font-bold">
          {change ? 'Elegí tu contraseña' : 'Recuperar contraseña'}
        </h1>
        {expired ? (
          <p role="alert">
            El enlace venció o ya fue usado.{' '}
            <Link className="text-link underline" to="/recuperar">
              Pedir otro enlace
            </Link>
          </p>
        ) : sent ? (
          <p role="status">
            Si tu cuenta está habilitada, vas a recibir un enlace por email. Si no llega, pedile uno
            al administrador.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {change ? (
              <>
                {session && (!manual || verified) && (
                  <p className="break-all text-sm text-muted-foreground">{session.user.email}</p>
                )}
                <Label htmlFor="password">Nueva contraseña</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  required
                  placeholder="Al menos 10 caracteres"
                />
                <Label htmlFor="confirm">Repetí la contraseña</Label>
                <Input
                  id="confirm"
                  name="confirm"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  required
                />
              </>
            ) : (
              <>
                <Label htmlFor="email">Email de tu cuenta</Label>
                <Input type="email" name="email" id="email" required autoComplete="email" />
              </>
            )}
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" disabled={pending} className="w-full">
              {pending ? 'Un momento…' : change ? 'Guardar contraseña' : 'Enviar enlace'}
            </Button>
          </form>
        )}
        <Link className="block text-sm font-semibold text-link" to="/login">
          Volver al inicio
        </Link>
      </Panel>
    </main>
  )
}
