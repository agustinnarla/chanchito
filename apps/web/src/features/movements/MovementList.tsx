import { formatDate, groupEntriesByDay, type MonthEntry, type Movement } from '@chanchito/core'
import { useState } from 'react'
import { Icon } from '@/components/Icon'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { TransferItem } from '@/features/transfers/TransferItem'
import { useStaggerIn } from '@/lib/use-stagger-in'
import { DeleteMovementDialog } from './DeleteMovementDialog'
import { MovementDialog } from './MovementDialog'
import { MovementItem } from './MovementItem'
import { SetAsideItem } from './SetAsideItem'
import { entryKey } from './use-month-entries'

type Props = {
  label: string
  entries: MonthEntry[]
  /** With more than one account, each movement says which one it belongs to (spec 015). */
  showAccount?: boolean
  /** The account the list is filtered by, so its transfers get a sign. */
  accountId?: string
}

/**
 * The month's movements, transfers, savings and investments (specs 012 and 015) grouped by day,
 * newest first (they come sorted). Remount it to stagger them again.
 */
export function MovementList({ label, entries, showAccount = false, accountId }: Props) {
  const ref = useStaggerIn<HTMLElement>('h3, li')
  return (
    <section ref={ref} aria-label={label} className="space-y-2">
      {groupEntriesByDay(entries).map((day) => (
        <div key={day.date}>
          <h3 className="px-3.5 pt-2 pb-1 text-[13px] font-semibold text-muted-foreground">
            {day.label}
          </h3>
          <ul aria-label={day.label}>
            {day.entries.map((entry) =>
              entry.kind === 'movement' ? (
                <MovementRow
                  key={entryKey(entry)}
                  movement={entry.movement}
                  showAccount={showAccount}
                />
              ) : entry.kind === 'transfer' ? (
                <TransferItem
                  key={entryKey(entry)}
                  transfer={entry.transfer}
                  accountId={accountId}
                />
              ) : (
                <SetAsideItem key={entryKey(entry)} entry={entry} />
              ),
            )}
          </ul>
        </div>
      ))}
    </section>
  )
}

function MovementRow({ movement, showAccount }: { movement: Movement; showAccount: boolean }) {
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const describe = `${movement.category.name} del ${formatDate(movement.occurredOn)}`
  const description = movement.description ?? 'Sin descripción'

  return (
    <>
      <MovementItem
        movement={movement}
        detail={showAccount ? `${movement.account.name} · ${description}` : description}
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Acciones del movimiento de ${describe}`}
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
        }
      />
      <MovementDialog open={editing} onOpenChange={setEditing} movement={movement} />
      <DeleteMovementDialog movement={movement} open={deleting} onOpenChange={setDeleting} />
    </>
  )
}
