import {
  defaultAccountId,
  formatAmountForInput,
  groupAccountsByCurrency,
  parseTransferForm,
  todayIso,
  transferTargets,
  type Account,
  type Currency,
  type Transfer,
  type TransferFormErrors,
  type TransferFormValues,
} from '@chanchito/core'
import { useId, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { DialogActions } from '@/components/DialogActions'
import { FormField } from '@/components/FormField'
import { Loading, Skeleton } from '@/components/Skeleton'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAccounts } from '@/features/accounts/hooks'
import { useCreateTransfer, useUpdateTransfer } from './hooks'

const SYMBOL: Record<Currency, string> = { ARS: '$', USD: 'US$' }
const GROUP_LABELS: Record<Currency, string> = { ARS: 'Pesos', USD: 'Dólares' }
const CURRENCY_NAMES: Record<Currency, string> = { ARS: 'pesos', USD: 'dólares' }

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Transfer to edit; undefined to create one. */
  transfer?: Transfer
}

export function TransferDialog({ open, onOpenChange, transfer }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{transfer ? 'Editar transferencia' : 'Transferir'}</DialogTitle>
          <DialogDescription>
            Mover plata entre tus cuentas de la misma moneda no es un gasto ni un ingreso.
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while open: data is loaded and the form starts fresh each time. */}
        <TransferDialogBody transfer={transfer} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function TransferDialogBody({ transfer, onDone }: { transfer?: Transfer; onDone: () => void }) {
  const accounts = useAccounts()
  if (accounts.isPending) {
    return (
      <Loading label="Cargando cuentas…" className="space-y-3">
        <Skeleton className="h-12 rounded-[16px]" />
        <Skeleton className="h-12 rounded-[16px]" />
      </Loading>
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
  return <TransferForm accounts={accounts.data} transfer={transfer} onDone={onDone} />
}

function initialValues(accounts: Account[], transfer?: Transfer): TransferFormValues {
  if (!transfer) {
    return {
      fromAccountId: defaultAccountId(accounts, null),
      toAccountId: '',
      amount: '',
      occurredOn: todayIso(),
      description: '',
    }
  }
  return {
    fromAccountId: transfer.from.id,
    toAccountId: transfer.to.id,
    amount: formatAmountForInput(transfer.amount.amount),
    occurredOn: transfer.occurredOn,
    description: transfer.description ?? '',
  }
}

type FormProps = { accounts: Account[]; transfer?: Transfer; onDone: () => void }

function TransferForm({ accounts, transfer, onDone }: FormProps) {
  const id = useId()
  const [values, setValues] = useState(() => initialValues(accounts, transfer))
  const [errors, setErrors] = useState<TransferFormErrors>({})
  const create = useCreateTransfer()
  const update = useUpdateTransfer()
  const save = transfer ? update : create

  // Active accounts, plus the transfer's own source if it was archived
  const sources = groupAccountsByCurrency(
    accounts.map((a) => (a.id === transfer?.from.id ? { ...a, archived: false } : a)),
  )
  const from = accounts.find((a) => a.id === values.fromAccountId)
  const targets = transferTargets(accounts, values.fromAccountId, transfer?.to.id)

  function change<K extends keyof TransferFormValues>(field: K, value: TransferFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    save.reset()
  }

  function changeFrom(fromAccountId: string) {
    const nextTargets = transferTargets(accounts, fromAccountId, transfer?.to.id)
    setValues((current) => ({
      ...current,
      fromAccountId,
      // Keep the target only if it still fits (same currency, not the source)
      toAccountId: nextTargets.some((a) => a.id === current.toAccountId) ? current.toAccountId : '',
    }))
    setErrors((current) => ({ ...current, fromAccountId: undefined, toAccountId: undefined }))
    save.reset()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = parseTransferForm(values, accounts)
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    const onSuccess = () => {
      onDone()
      toast.success('Transferencia guardada')
    }
    if (transfer) update.mutate({ id: transfer.id, input: result.data }, { onSuccess })
    else create.mutate(result.data, { onSuccess })
  }

  const fieldId = (field: keyof TransferFormValues) => `${id}-${field}`
  const errorId = (field: keyof TransferFormValues) => `${id}-${field}-error`
  const describedBy = (field: keyof TransferFormValues) =>
    errors[field] ? errorId(field) : undefined
  const selectClassName =
    'h-12 w-full rounded-[16px] border border-input bg-transparent px-4 text-base disabled:opacity-50'
  const noTargets = from !== undefined && targets.length === 0

  return (
    <form aria-label="Transferencia" className="space-y-5" noValidate onSubmit={handleSubmit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          label="Desde"
          htmlFor={fieldId('fromAccountId')}
          error={errors.fromAccountId}
          errorId={errorId('fromAccountId')}
        >
          <select
            id={fieldId('fromAccountId')}
            value={values.fromAccountId}
            onChange={(event) => changeFrom(event.target.value)}
            aria-invalid={Boolean(errors.fromAccountId)}
            aria-describedby={describedBy('fromAccountId')}
            className={selectClassName}
          >
            {values.fromAccountId === '' && <option value="">Elegí una cuenta</option>}
            {(['ARS', 'USD'] as const).map(
              (currency) =>
                sources[currency].length > 0 && (
                  <optgroup key={currency} label={GROUP_LABELS[currency]}>
                    {sources[currency].map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </optgroup>
                ),
            )}
          </select>
        </FormField>
        <FormField
          label="Hacia"
          htmlFor={fieldId('toAccountId')}
          error={errors.toAccountId}
          errorId={errorId('toAccountId')}
        >
          <select
            id={fieldId('toAccountId')}
            value={values.toAccountId}
            onChange={(event) => change('toAccountId', event.target.value)}
            disabled={noTargets}
            aria-invalid={Boolean(errors.toAccountId)}
            aria-describedby={describedBy('toAccountId')}
            className={selectClassName}
          >
            <option value="">Elegí una cuenta</option>
            {targets.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      {noTargets && (
        <p className="rounded-[18px] bg-surface p-4 text-sm">
          Necesitás otra cuenta en {CURRENCY_NAMES[from.currency]} para transferir.
        </p>
      )}

      <div>
        <div className="flex items-center gap-2 rounded-[20px] bg-surface py-2 pr-2 pl-4 focus-within:ring-3 focus-within:ring-ring/40 sm:gap-3 sm:pl-5">
          <label htmlFor={fieldId('amount')} className="sr-only">
            Monto
          </label>
          <span aria-hidden="true" className="font-mono text-xl text-muted-foreground sm:text-2xl">
            {SYMBOL[from?.currency ?? 'ARS']}
          </span>
          <input
            id={fieldId('amount')}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={values.amount}
            onChange={(event) => change('amount', event.target.value)}
            aria-invalid={Boolean(errors.amount)}
            aria-describedby={describedBy('amount')}
            className="w-0 min-w-0 flex-1 bg-transparent py-2 font-mono text-2xl font-medium outline-none placeholder:text-muted-foreground/60 sm:text-3xl"
          />
        </div>
        {errors.amount && (
          <p id={errorId('amount')} className="mt-2 text-sm text-destructive">
            {errors.amount}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <FormField
          label="Fecha"
          htmlFor={fieldId('occurredOn')}
          error={errors.occurredOn}
          errorId={errorId('occurredOn')}
        >
          <Input
            id={fieldId('occurredOn')}
            type="date"
            value={values.occurredOn}
            onChange={(event) => change('occurredOn', event.target.value)}
            aria-invalid={Boolean(errors.occurredOn)}
            aria-describedby={describedBy('occurredOn')}
          />
        </FormField>
        <FormField
          label="Descripción (opcional)"
          htmlFor={fieldId('description')}
          error={errors.description}
          errorId={errorId('description')}
        >
          <Input
            id={fieldId('description')}
            placeholder="Ej: Para el finde"
            value={values.description}
            onChange={(event) => change('description', event.target.value)}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={describedBy('description')}
          />
        </FormField>
      </div>

      {save.isError && (
        <p role="alert" className="text-sm text-destructive">
          {save.error.message}
        </p>
      )}

      <DialogActions>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending || noTargets}>
          {save.isPending ? 'Guardando…' : 'Guardar'}
        </Button>
      </DialogActions>
    </form>
  )
}
