import { defaultAccountId, type Movement, type MovementInput } from '@chanchito/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Loading, Skeleton } from '@/components/Skeleton'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAccounts, useLastUsedAccountId } from '@/features/accounts/hooks'
import { useCategories } from '@/features/categories/hooks'
import { useCreateMovement, useUpdateMovement } from './hooks'
import { MovementForm } from './MovementForm'

type Props = {
  monthly?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Movement to edit; undefined to create a new one. */
  movement?: Movement
}

export function MovementDialog({ open, onOpenChange, movement, monthly = false }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {movement ? 'Editar movimiento' : monthly ? 'Programar un fijo' : 'Nuevo movimiento'}
          </DialogTitle>
          <DialogDescription>Ingresos y gastos, en pesos o en dólares.</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open: data is loaded and the form starts fresh each time. */}
        <MovementDialogBody
          monthly={monthly}
          movement={movement}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function MovementDialogBody({
  movement,
  onDone,
  monthly,
}: {
  movement?: Movement
  onDone: () => void
  monthly: boolean
}) {
  const [repeat, setRepeat] = useState(monthly)
  const client = useQueryClient()
  const schedule = useMutation({
    mutationFn: async (input: MovementInput) =>
      (await import('../planner/api')).monthlyApi.schedule(input),
    onSuccess: () => client.invalidateQueries({ queryKey: ['monthly'] }),
  })
  const categories = useCategories()
  const accounts = useAccounts()
  const lastUsed = useLastUsedAccountId()
  const create = useCreateMovement()
  const update = useUpdateMovement()
  const save = movement ? update : repeat ? schedule : create

  function handleSubmit(input: MovementInput) {
    const onSuccess = () => {
      onDone()
      toast.success(repeat ? 'Fijo programado' : 'Movimiento guardado')
    }
    if (movement) {
      update.mutate({ id: movement.id, input }, { onSuccess })
    } else {
      if (repeat) schedule.mutate(input, { onSuccess })
      else create.mutate(input, { onSuccess })
    }
  }

  const failed = [categories, accounts].filter((query) => query.isError)
  const retry = () => failed.forEach((query) => void query.refetch())
  // Once the form is shown it stays until the dialog closes (spec 023): a refetch can't take away
  // what was typed, even when it sends a query without data back to pending.
  const [formShown, setFormShown] = useState(false)

  const loading = (
    <Loading label="Preparando el movimiento…" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-21 rounded-[18px]" />
      ))}
    </Loading>
  )
  // Only without data: a failed refetch keeps the form
  if (!categories.data || !accounts.data) {
    if (!failed.some((query) => !query.data)) return loading
    return (
      <div className="space-y-3">
        <div role="alert" className="text-destructive">
          {!categories.data && categories.isError && <p>No se pudieron cargar las categorías.</p>}
          {!accounts.data && accounts.isError && <p>No se pudieron cargar las cuentas.</p>}
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={retry}>
          Reintentar
        </Button>
      </div>
    )
  }
  if (!formShown) {
    if (!movement && lastUsed.isPending) return loading
    if (!movement && !accounts.data.some((a) => !a.archived)) {
      return (
        <p className="rounded-[18px] bg-surface p-4 text-sm">
          Primero creá una cuenta: cada movimiento sale de una o entra a una.{' '}
          <Link to="/cuentas" className="font-semibold underline" onClick={onDone}>
            Ir a Cuentas
          </Link>
          .
        </p>
      )
    }
    setFormShown(true)
  }
  return (
    <>
      {failed.length > 0 && (
        <div className="space-y-2 rounded-[18px] bg-surface p-4 text-sm">
          <p role="status">
            No pudimos actualizar tus cuentas o categorías. Podés seguir con las que ya estaban.
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={retry}>
            Reintentar
          </Button>
        </div>
      )}
      <MovementForm
        repeat={repeat}
        onRepeatChange={movement || monthly ? undefined : setRepeat}
        categories={categories.data}
        accounts={accounts.data}
        // If the last used account can't be loaded, start with the first one
        defaultAccountId={defaultAccountId(accounts.data, lastUsed.data ?? null)}
        movement={movement}
        saving={save.isPending}
        saveError={save.error?.message ?? null}
        onSubmit={handleSubmit}
        onCancel={onDone}
      />
    </>
  )
}
