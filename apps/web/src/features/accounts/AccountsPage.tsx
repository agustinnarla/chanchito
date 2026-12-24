import {
  accountBalance,
  accountTotals,
  formatMoney,
  groupAccountsByCurrency,
  todayIso,
  type Account,
  type AccountFlows,
  type Currency,
} from '@chanchito/core'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { CategoryEmoji } from '@/components/CategoryEmoji'
import { Icon } from '@/components/Icon'
import { Panel } from '@/components/Panel'
import { Shaped } from '@/components/Shaped'
import { Loading, Skeleton, SkeletonRows } from '@/components/Skeleton'
import { StaggerList } from '@/components/StaggerList'
import { Button } from '@/components/ui/button'
import { TransferDialog } from '@/features/transfers/TransferDialog'
import { cn } from '@/lib/utils'
import { AccountDialog } from './AccountDialog'
import { DeleteAccountDialog } from './DeleteAccountDialog'
import { useAccountFlows, useAccounts, useRestoreAccount } from './hooks'

const GROUP_TITLES: Record<Currency, string> = { ARS: 'Pesos', USD: 'Dólares' }

const NO_FLOWS: AccountFlows = { movements: [], transfers: [] }

export function AccountsPage() {
  const accounts = useAccounts()
  const flows = useAccountFlows()
  const [creating, setCreating] = useState(false)
  const [transferring, setTransferring] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [deleting, setDeleting] = useState<Account | null>(null)

  const today = todayIso()
  const groups = groupAccountsByCurrency(accounts.data ?? [])
  const totals = accountTotals(accounts.data ?? [], flows.data ?? NO_FLOWS, today)
  // Balances need every movement and transfer; until they arrive, they aren't shown and accounts
  // can't be edited (spec 023)
  const balanceOf = (account: Account) =>
    flows.data ? accountBalance(account, flows.data, today) : undefined

  return (
    <div className="space-y-4">
      <Panel className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Cuentas</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => setTransferring(true)}>
            <Icon name="swap_horiz" className="size-5" />
            Transferir
          </Button>
          <Button variant="secondary" onClick={() => setCreating(true)}>
            <Icon name="add" className="size-5" />
            Nueva cuenta
          </Button>
        </div>
      </Panel>

      {accounts.isPending ? (
        <Panel>
          <Loading label="Cargando cuentas…">
            <SkeletonRows count={3} />
          </Loading>
        </Panel>
      ) : accounts.isError ? (
        <Panel role="alert" className="space-y-2">
          <p className="text-destructive">No se pudieron cargar las cuentas.</p>
          <Button variant="secondary" size="sm" onClick={() => void accounts.refetch()}>
            Reintentar
          </Button>
        </Panel>
      ) : accounts.data.length === 0 ? (
        <Panel>
          <p className="text-muted-foreground">
            Todavía no tenés cuentas. Creá una para cada lugar donde tenés plata: efectivo, banco o
            billetera virtual.
          </p>
        </Panel>
      ) : (
        <>
          {flows.isPending && (
            <p role="status" className="px-5 text-sm text-muted-foreground">
              Calculando saldos…
            </p>
          )}
          {flows.isError && (
            <Panel role="alert" className="space-y-2">
              <p className="text-destructive">{flows.error.message}</p>
              <Button variant="secondary" size="sm" onClick={() => void flows.refetch()}>
                Reintentar
              </Button>
            </Panel>
          )}
          {(['ARS', 'USD'] as const).map(
            (currency) =>
              groups[currency].length > 0 && (
                <AccountGroup
                  key={currency}
                  title={GROUP_TITLES[currency]}
                  total={flows.data ? formatMoney(totals[currency]) : undefined}
                  loading={flows.isPending}
                  accounts={groups[currency]}
                  balanceOf={balanceOf}
                  onPick={setEditing}
                />
              ),
          )}
          {groups.archived.length > 0 && (
            <ArchivedSection
              accounts={groups.archived}
              balanceOf={balanceOf}
              loading={flows.isPending}
              onDelete={setDeleting}
            />
          )}
        </>
      )}

      <AccountDialog open={creating} onOpenChange={setCreating} />
      <TransferDialog open={transferring} onOpenChange={setTransferring} />
      {editing && flows.data && (
        <AccountDialog
          open
          onOpenChange={(open) => !open && setEditing(null)}
          editing={{
            account: editing,
            balance: accountBalance(editing, flows.data, today),
            flows: flows.data,
          }}
          onDelete={() => {
            setDeleting(editing)
            setEditing(null)
          }}
        />
      )}
      {deleting && (
        <DeleteAccountDialog
          account={deleting}
          open
          onOpenChange={(open) => !open && setDeleting(null)}
        />
      )}
    </div>
  )
}

type BalanceOf = (account: Account) => ReturnType<typeof accountBalance> | undefined

/** A figure not known yet: a placeholder while it loads, or that it couldn't be calculated. */
function Unknown({ loading }: { loading: boolean }) {
  return loading ? (
    <Skeleton className="inline-block h-4 w-28 align-middle" />
  ) : (
    <span className="text-muted-foreground">No disponible</span>
  )
}

type BalanceProps = { account: Account; balanceOf: BalanceOf; loading: boolean }

function Balance({ account, balanceOf, loading }: BalanceProps) {
  const balance = balanceOf(account)
  if (!balance) return <Unknown loading={loading} />
  return (
    <span className={cn(balance.amount < 0 && 'text-destructive')}>{formatMoney(balance)}</span>
  )
}

type GroupProps = {
  title: string
  /** Formatted total of the group's balances; undefined without them. */
  total: string | undefined
  loading: boolean
  accounts: Account[]
  balanceOf: BalanceOf
  onPick: (account: Account) => void
}

function AccountGroup({ title, total, loading, accounts, balanceOf, onPick }: GroupProps) {
  const headingId = useId()
  return (
    <Panel aria-labelledby={headingId} className="px-2 sm:px-3">
      <div className="mx-2 mb-3 flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-surface px-4 py-3">
        <h2 id={headingId} className="text-lg font-semibold">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">
          Total{' '}
          <span className="font-mono text-lg font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]">
            {total ?? <Unknown loading={loading} />}
          </span>
        </p>
      </div>
      <StaggerList>
        {accounts.map((account) => (
          <li key={account.id}>
            <button
              type="button"
              disabled={total === undefined}
              onClick={() => onPick(account)}
              aria-label={`Editar ${account.name}`}
              className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-[20px] px-3 py-3 text-left transition-[background-color,opacity] enabled:hover:bg-surface disabled:opacity-60 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
            >
              <Shaped
                shape="cookie"
                className="row-span-2 size-12 sm:row-span-1"
                shapeClassName="bg-surface"
              >
                <CategoryEmoji emoji={account.emoji} />
              </Shaped>
              <span className="min-w-0 truncate text-[15px] font-semibold">{account.name}</span>
              <span className="col-start-2 font-mono text-[15px] font-medium [overflow-wrap:anywhere] sm:col-start-3">
                <Balance account={account} balanceOf={balanceOf} loading={loading} />
              </span>
            </button>
          </li>
        ))}
      </StaggerList>
    </Panel>
  )
}

function ArchivedSection({
  accounts,
  balanceOf,
  loading,
  onDelete,
}: {
  accounts: Account[]
  balanceOf: BalanceOf
  loading: boolean
  onDelete: (account: Account) => void
}) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  return (
    <Panel aria-label="Archivadas" className="px-3 py-2 sm:px-3 sm:py-2">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen(!open)}
          className="flex h-13 w-full items-center justify-between rounded-2xl px-3 text-[15px] font-medium text-muted-foreground hover:bg-surface"
        >
          Archivadas ({accounts.length})
          <Icon
            name="keyboard_arrow_down"
            className={cn('transition-transform duration-300 ease-standard', open && 'rotate-180')}
          />
        </button>
      </h2>
      {open && (
        <div
          id={listId}
          className="px-3 pb-3 duration-300 ease-emphasized animate-in fade-in slide-in-from-top-2"
        >
          <p className="mb-2 text-sm text-muted-foreground">
            Tienen movimientos, así que no se ofrecen al cargar nuevos. Podés restaurarlas.
          </p>
          <ul>
            {accounts.map((account) => (
              <ArchivedItem
                key={account.id}
                account={account}
                balanceOf={balanceOf}
                loading={loading}
                onDelete={onDelete}
              />
            ))}
          </ul>
        </div>
      )}
    </Panel>
  )
}

function ArchivedItem({
  account,
  balanceOf,
  loading,
  onDelete,
}: {
  account: Account
  balanceOf: BalanceOf
  loading: boolean
  onDelete: (account: Account) => void
}) {
  const restore = useRestoreAccount()

  function handleRestore() {
    restore.mutate(account, {
      onSuccess: () => toast.success(`Se restauró «${account.name}».`),
      onError: (error) => toast.error(error.message),
    })
  }

  return (
    <li className="flex items-center gap-3 py-2">
      <CategoryEmoji emoji={account.emoji} />
      <span className="min-w-0 flex-1 truncate">{account.name}</span>
      <span className="font-mono text-sm">
        <Balance account={account} balanceOf={balanceOf} loading={loading} />
      </span>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Restaurar ${account.name}`}
        disabled={restore.isPending}
        onClick={handleRestore}
      >
        <Icon name="unarchive" className="size-5" />
        Restaurar
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Eliminar ${account.name}`}
        className="text-muted-foreground"
        onClick={() => onDelete(account)}
      >
        <Icon name="delete" className="size-5" />
      </Button>
    </li>
  )
}
