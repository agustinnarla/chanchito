import { useQueryClient } from '@tanstack/react-query'
import { signInWithPassword } from '@chanchito/data'
import type { Session } from '@supabase/supabase-js'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { AuthContext, type AuthContextValue } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    let changed = false
    let owner: string | undefined
    function accept(next: Session | null) {
      if (!active) return
      if (!next || next.user.id !== owner) client.clear()
      owner = next?.user.id
      setSession(next)
      setLoading(false)
    }
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      changed = true
      accept(next)
    })
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!changed) accept(data.session)
      })
      .catch(() => {
        if (!changed) accept(null)
      })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      loading,
      signIn: (email, password) => signInWithPassword(supabase, email, password),
      signOut: async () => {
        await supabase.auth.signOut()
      },
    }),
    [session, loading],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
