import {
  addMonths,
  currentMonth,
  forecast,
  formatDate,
  formatMoney,
  formatMonthLabel,
  formatSignedMoney,
  monthOf,
  todayIso,
} from '@chanchito/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { Icon } from '@/components/Icon'
import { Panel } from '@/components/Panel'
import { Button } from '@/components/ui/button'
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
import { useAccounts } from '@/features/accounts/hooks'
import { listAccountFlows } from '@/features/accounts/api'
import { MovementDialog } from '@/features/movements/MovementDialog'
import { queryKeys } from '@/lib/query-keys'
import { cn } from '@/lib/utils'
import { monthlyApi } from './api'

type Rule = Awaited<ReturnType<typeof monthlyApi.list>>[number]
const monthlyKey = ['monthly']

export function PlannerPage() {
  const client = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [stopping, setStopping] = useState<Rule | null>(null)
  const rules = useQuery({ queryKey: monthlyKey, queryFn: monthlyApi.list, refetchInterval: 60000 })
  const cancel = useMutation({
    mutationFn: monthlyApi.cancel,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: monthlyKey })
      setStopping(null)
      toast.success('Fijo cancelado')
    },
  })
  return (
    <div className="space-y-4">
      <Panel className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Calendario y fijos</h1>
        <Button onClick={() => setCreating(true)}>
          <Icon name="add" />
          Programar un fijo
        </Button>
      </Panel>
      {rules.isPending ? (
        <p role="status">Cargando fijos…</p>
      ) : rules.isError ? (
        <Panel role="alert">
          <p>{rules.error.message}</p>
          <Button variant="secondary" onClick={() => void rules.refetch()}>
            Reintentar
          </Button>
        </Panel>
      ) : (
        <>
          <Calendar rules={rules.data} />
          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">Gastos e ingresos fijos</h2>
            {rules.data.length === 0 && (
              <p className="text-muted-foreground">
                Todavía no tenés fijos. Programá el alquiler, los servicios o tu sueldo para
                registrarlos cada mes.
              </p>
            )}
            {rules.data.map((r) => {
              const paused = r.category.archived_at || r.account.archived_at
              const income = r.category.kind === 'income'
              return (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center gap-3 rounded-[20px] bg-surface p-4"
                >
                  <div className="min-w-40 flex-1 break-words">
                    <p className="font-semibold">{r.description || r.category.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {r.account.name} · Día {Number(r.starts_on.slice(-2))} de cada mes
                    </p>
                    <p className="text-sm">
                      {paused
                        ? 'Pausado por cuenta o categoría archivada'
                        : 'Próxima fecha · ' + formatDate(r.next_on)}
                    </p>
                  </div>
                  <span className={cn('font-mono font-semibold', income && 'text-income')}>
                    {formatSignedMoney({
                      amount: income ? r.amount : -r.amount,
                      currency: r.currency,
                    })}
                  </span>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      cancel.reset()
                      setStopping(r)
                    }}
                  >
                    Dejar de repetir
                  </Button>
                </div>
              )
            })}
          </Panel>
        </>
      )}
      <MovementDialog monthly open={creating} onOpenChange={setCreating} />
      <AlertDialog
        open={!!stopping}
        onOpenChange={(open) => {
          if (!open) setStopping(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Cancelar «{stopping?.description || stopping?.category.name}»?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Se detendrán las próximas repeticiones. Los movimientos ya registrados se conservan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {cancel.error && (
            <p role="alert" className="text-destructive">
              {cancel.error.message}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancel.isPending}>Volver</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={cancel.isPending}
              onClick={(e) => {
                e.preventDefault()
                if (stopping) cancel.mutate(stopping.id)
              }}
            >
              Cancelar fijo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function Calendar({ rules }: { rules: Rule[] }) {
  const accounts = useAccounts()
  const flows = useQuery({
    queryKey: [...queryKeys.accounts, 'flows', rules.map((r) => [r.id, r.next_on])],
    queryFn: listAccountFlows,
  })
  const [offset, setOffset] = useState(0)
  const [selected, select] = useState<string | null>(null)
  const month = addMonths(currentMonth(), offset)
  const today = todayIso()
  if (accounts.error || flows.error)
    return (
      <Panel role="alert">
        No se pudieron calcular los saldos.{' '}
        <Button
          variant="ghost"
          onClick={() => {
            void accounts.refetch()
            void flows.refetch()
          }}
        >
          Reintentar
        </Button>
      </Panel>
    )
  if (!accounts.data || !flows.data) return <Panel role="status">Calculando saldos…</Panel>
  const plan = forecast(accounts.data, flows.data, rules, today, month)
  const days = plan.days.filter((d) => monthOf(d.date) === month)
  const filter = days.some((d) => d.date === selected) ? selected : null
  const shown = days.filter((d) => !filter || d.date === filter)
  const first = new Date(month + '-01T00:00:00Z')
  const count = new Date(Date.parse(addMonths(month, 1) + '-01') - 86400000).getUTCDate()
  function change(delta: number) {
    setOffset(offset + delta)
    select(null)
  }
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(20rem,2fr)_3fr]">
      <Panel className="space-y-4">
        <div className="flex items-center justify-between">
          <Button
            size="icon"
            variant="ghost"
            aria-label="Mes anterior"
            disabled={!offset}
            onClick={() => change(-1)}
          >
            <Icon name="chevron_left" />
          </Button>
          <h2 aria-live="polite" className="text-lg font-semibold">
            {formatMonthLabel(month)}
          </h2>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Mes siguiente"
            disabled={offset === 11}
            onClick={() => change(1)}
          >
            <Icon name="chevron_right" />
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center text-sm">
          {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map((day) => (
            <span key={day} className="pb-2 text-muted-foreground">
              {day}
            </span>
          ))}
          {Array.from({ length: count }, (_, index) => {
            const date = month + '-' + String(index + 1).padStart(2, '0')
            const events = days.filter((d) => d.date === date)
            const warning = events.some((d) => d.balance.amount < 0)
            const active = filter === date
            return (
              <button
                key={date}
                style={
                  index === 0 ? { gridColumnStart: ((first.getUTCDay() + 6) % 7) + 1 } : undefined
                }
                disabled={!events.length}
                aria-label={formatDate(date) + (warning ? ' · Saldo negativo' : '')}
                aria-pressed={active}
                aria-current={date === today ? 'date' : undefined}
                onClick={() => select(active ? null : date)}
                className={cn(
                  'relative mx-auto h-11 w-full max-w-11 rounded-full disabled:text-muted-foreground',
                  date === today && 'ring-1 ring-primary',
                  events.length > 0 &&
                    'bg-secondary font-bold text-secondary-foreground hover:brightness-95',
                  active && 'bg-primary text-primary-foreground',
                )}
              >
                {index + 1}
                {warning ? (
                  // A shape, not only a color, in the cell's text color (spec 023)
                  <Icon
                    name="warning"
                    className="absolute bottom-0.5 left-1/2 size-3 -translate-x-1/2"
                  />
                ) : (
                  events.length > 0 && (
                    <span className="absolute bottom-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-current" />
                  )
                )}
              </button>
            )
          })}
        </div>
        <p className="text-sm text-muted-foreground">
          Elegí un día marcado para ver sus movimientos.{' '}
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Icon name="warning" className="size-3.5" />
            Saldo negativo
          </span>
        </p>
        {offset === 0 && accounts.data.some((a) => !a.archived && a.currency === 'ARS') && (
          <div className="rounded-[20px] bg-surface p-4">
            <p className="font-semibold">
              🐷 {formatMoney({ amount: plan.daily, currency: 'ARS' })} por día hasta fin de mes
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Estimación según el menor saldo previsto en pesos. No descuenta metas ni compras de
              bitcoin.
            </p>
          </div>
        )}
      </Panel>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Próximos movimientos</h2>
          {filter && (
            <Button size="sm" variant="ghost" onClick={() => select(null)}>
              Ver todo el mes
            </Button>
          )}
        </div>
        {shown.length === 0 && (
          <p className="text-muted-foreground">No hay movimientos pendientes para este mes.</p>
        )}
        {shown.map(({ date, items, balance, account }) => (
          <article key={date + account.id} className="space-y-2 rounded-[20px] bg-surface p-4">
            <h3 className="font-semibold">
              {formatDate(date)} · {account.name}
            </h3>
            {items.map((item, i) => (
              <div className="flex flex-wrap justify-between gap-2" key={i}>
                <span className="min-w-0 break-words">{item.label}</span>
                <span className={cn('font-mono', item.amount > 0 && 'text-income')}>
                  {formatSignedMoney({ amount: item.amount, currency: balance.currency })}
                </span>
              </div>
            ))}
            <p
              className={cn(
                'border-t pt-2 text-sm font-semibold',
                balance.amount < 0 ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {balance.amount < 0 ? 'Saldo negativo' : 'Saldo al cierre'} · {formatMoney(balance)}
            </p>
          </article>
        ))}
      </Panel>
    </div>
  )
}
