import { formatDate, formatTransferAmount, type Transfer } from '@chanchito/core'
import { useState, type MouseEvent } from 'react'
import { toast } from 'sonner'
import { Icon } from '@/components/Icon'
import { Shaped } from '@/components/Shaped'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useDeleteTransfer } from './hooks'
import { TransferDialog } from './TransferDialog'

type Props = {
  transfer: Transfer
  /** The account the list is filtered by: its transfers get a sign (spec 015). */
  accountId?: string
}

/**
 * Money moved between two accounts: not income nor expense, so the amount has no sign and a
 * secondary color, unless the list looks at one of its accounts.
 */
export function TransferItem({ transfer, accountId }: Props) {
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const title = `Transferencia · ${transfer.from.name} → ${transfer.to.name}`

  return (
    <>
      <li className="group @container flex items-center gap-3.5 rounded-[20px] px-3 py-2.5 sm:px-3.5">
        <Shaped shape="cookie" className="size-12" shapeClassName="shape-morph bg-surface">
          <Icon name="swap_horiz" className="size-6 text-muted-foreground" />
        </Shaped>
        <div className="min-w-0 flex-1 @sm:flex @sm:items-center @sm:gap-3.5">
          <div className="min-w-0 @sm:flex-1">
            <p className="truncate text-[15px] font-semibold">{title}</p>
            <p className="truncate text-sm text-muted-foreground">
              {transfer.description ?? 'Entre tus cuentas'}
            </p>
          </div>
          <p className="mt-0.5 font-mono text-[15px] font-medium [overflow-wrap:anywhere] text-muted-foreground @sm:mt-0">
            {formatTransferAmount(transfer, accountId)}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Acciones de la transferencia de ${transfer.from.name} a ${transfer.to.name} del ${formatDate(transfer.occurredOn)}`}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-surface"
          >
            <Icon name="more_vert" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => setEditing(true)}>
              <Icon name="edit" />
              Editar
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
              <Icon name="delete" />
              Eliminar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </li>
      <TransferDialog open={editing} onOpenChange={setEditing} transfer={transfer} />
      <DeleteTransferDialog transfer={transfer} open={deleting} onOpenChange={setDeleting} />
    </>
  )
}

type DeleteProps = { transfer: Transfer; open: boolean; onOpenChange: (open: boolean) => void }

function DeleteTransferDialog({ transfer, open, onOpenChange }: DeleteProps) {
  const remove = useDeleteTransfer()

  function handleConfirm(event: MouseEvent<HTMLButtonElement>) {
    // Keep the dialog open until the delete finishes, so an error can be shown.
    event.preventDefault()
    remove.mutate(transfer.id, {
      onSuccess: () => {
        onOpenChange(false)
        toast.success('Transferencia eliminada')
      },
    })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) remove.reset()
        onOpenChange(next)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar esta transferencia?</AlertDialogTitle>
          <AlertDialogDescription>
            {transfer.from.name} → {transfer.to.name} · {formatDate(transfer.occurredOn)} ·{' '}
            {formatTransferAmount(transfer)}. Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {remove.isError && (
          <p role="alert" className="text-sm text-destructive">
            {remove.error.message}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={handleConfirm}
          >
            Eliminar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
