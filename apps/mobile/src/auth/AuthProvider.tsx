import { signInWithPassword } from '@chanchito/data'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { wallet } from '@/features/planner/wallet'
import { supabase } from '@/lib/supabase'
import { AuthContext, type AuthContextValue } from './auth-context'

/** The session saved on the phone, kept up to date with Supabase's auth events. Needs a QueryClient. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const queryClient = useQueryClient()

  useEffect(() => {
    let active = true

    let changed = false
    let owner: string | undefined
    function accept(next: Session | null, event?: AuthChangeEvent) {
      if (!active) return
      if (!next || owner !== next.user.id) queryClient.clear()
      owner = next?.user.id
      try {
        // A null session can just mean there's no network yet: only signing out erases the reader.
        if (next) wallet?.resetUnless(next.user.id)
        else if (event === 'SIGNED_OUT') wallet?.resetUnless('')
      } catch {
        // The payment reader is optional: it must never keep the session from updating.
      }
      setSession(next)
      setLoading(false)
    }
    void supabase.auth.getSession().then(
      ({ data }) => {
        if (!changed) accept(data.session)
      },
      () => {
        if (!changed) accept(null)
      },
    )

    // Also fires when a refresh fails and the session ends, which takes the user back to login.
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // Signed out: forget the cached data, so it's never shown to the next session.
      changed = true
      accept(nextSession, event)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [queryClient])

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
