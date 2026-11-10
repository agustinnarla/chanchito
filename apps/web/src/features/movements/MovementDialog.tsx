import { defaultAccountId, type Movement, type MovementInput } from '@chanchito/core'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Loading, Skeleton } from '@/components/Skeleton'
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
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Movement to edit; undefined to create a new one. */
  movement?: Movement
}

export function MovementDialog({ open, onOpenChange, movement }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{movement ? 'Editar movimiento' : 'Nuevo movimiento'}</DialogTitle>
          <DialogDescription>Ingresos y gastos, en pesos o en dólares.</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open: data is loaded and the form starts fresh each time. */}
        <MovementDialogBody movement={movement} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function MovementDialogBody({ movement, onDone }: { movement?: Movement; onDone: () => void }) {
  const categories = useCategories()
  const accounts = useAccounts()
  const lastUsed = useLastUsedAccountId()
  const create = useCreateMovement()
  const update = useUpdateMovement()
  const save = movement ? update : create

  function handleSubmit(input: MovementInput) {
    const onSuccess = () => {
      onDone()
      toast.success('Movimiento guardado')
    }
    if (movement) {
      update.mutate({ id: movement.id, input }, { onSuccess })
    } else {
      create.mutate(input, { onSuccess })
    }
  }

  if (categories.isPending || accounts.isPending || (!movement && lastUsed.isPending)) {
    return (
      <Loading label="Cargando categorías…" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-21 rounded-[18px]" />
        ))}
      </Loading>
    )
  }
  if (categories.isError) {
    return (
      <p role="alert" className="text-destructive">
        No se pudieron cargar las categorías.
      </p>
    )
  }
  // Only without data: a failed refetch keeps the form and what was typed
  if (!accounts.data) {
    return (
      <p role="alert" className="text-destructive">
        No se pudieron cargar las cuentas.
      </p>
    )
  }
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
  return (
    <MovementForm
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
  )
}
