import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { expect, inject, it } from 'vitest'
import { anonClient, deleteTestUsers } from '../testing'

it('allows single-use private invitations and recovery without public registration', async () => {
  const local = inject('supabase')
  const admin = createClient(local.url, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const email = 'test-' + randomUUID() + '@example.com'
  const invite = await admin.auth.admin.generateLink({ type: 'invite', email })
  if (invite.error) throw invite.error
  try {
    for (const type of ['invite', 'recovery'] as const) {
      const link = type === 'invite' ? invite : await admin.auth.admin.generateLink({ type, email })
      if (link.error) throw link.error
      const token_hash = link.data.properties.hashed_token
      const client = anonClient(local)
      const result = await client.auth.verifyOtp({ type, token_hash })
      expect(result.error).toBeNull()
      expect(result.data.session?.user.id).toBe(invite.data.user.id)
      const password = randomUUID()
      expect((await client.auth.updateUser({ password })).error).toBeNull()
      expect(
        (await anonClient(local).auth.signInWithPassword({ email, password })).error,
      ).toBeNull()
      expect((await anonClient(local).auth.verifyOtp({ type, token_hash })).error).not.toBeNull()
    }
  } finally {
    await deleteTestUsers(local, invite.data.user)
  }
})
