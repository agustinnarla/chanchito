import { useSyncExternalStore } from 'react'

/**
 * Payment notices being saved right now, by user. Only in memory: it lets other screens know about a
 * request that outlives the one that sent it.
 */
const NONE: ReadonlySet<string> = new Set()
let saving: ReadonlyMap<string, ReadonlySet<string>> = new Map()
const listeners = new Set<() => void>()

function change(user: string, edit: (ids: Set<string>) => void) {
  const ids = new Set(saving.get(user))
  edit(ids)
  saving = new Map(saving).set(user, ids)
  listeners.forEach((listener) => listener())
}

export const startSaving = (user: string, id: string) => change(user, (ids) => ids.add(id))
export const finishSaving = (user: string, id: string) => change(user, (ids) => ids.delete(id))

/** For tests, so one can't leave a notice marked for the next. */
export function resetSavingPayments() {
  saving = new Map()
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The ids of the user's notices being saved. */
export function useSavingPayments(user: string) {
  return useSyncExternalStore(subscribe, () => saving.get(user) ?? NONE)
}
