import {
  formatBalanceForInput,
  initialBalanceFor,
  parseAccountForm,
  resolveCategoryEmoji,
  todayIso,
  type Account,
  type AccountFlows,
  type AccountFormErrors,
  type AccountFormValues,
  type Currency,
  type Money,
} from '@chanchito/core'
import { useId, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { DialogActions } from '@/components/DialogActions'
import { EmojiPicker } from '@/components/EmojiPicker'
import { FormField } from '@/components/FormField'
import { Icon } from '@/components/Icon'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCreateAccount, useUpdateAccount } from './hooks'

const CURRENCY_OPTIONS = [
  { value: 'ARS', label: 'Pesos' },
  { value: 'USD', label: 'Dólares' },
] as const satisfies readonly { value: Currency; label: string }[]

const SYMBOL: Record<Currency, string> = { ARS: '$', USD: 'US$' }

type Editing = {
  account: Account
  /** Today's balance, shown to adjust it. */
  balance: Money
  /** Every movement and transfer, to turn the new balance into an initial balance. */
  flows: AccountFlows
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Account to edit; undefined to create one. */
  editing?: Editing
  /** Asks to delete the account being edited. */
  onDelete?: () => void
}

export function AccountDialog({ open, onOpenChange, editing, onDelete }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar cuenta' : 'Nueva cuenta'}</DialogTitle>
          <DialogDescription>
            {editing
              ? `Cuenta en ${editing.account.currency === 'ARS' ? 'pesos' : 'dólares'}.`
              : 'Efectivo, banco o billetera virtual: dónde está tu plata.'}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while open: the form starts fresh each time. */}
        <AccountForm editing={editing} onDone={() => onOpenChange(false)} onDelete={onDelete} />
      </DialogContent>
    </Dialog>
  )
}

function initialValues(editing?: Editing): AccountFormValues {
  if (!editing) return { name: '', emoji: 'bank', currency: 'ARS', balance: '' }
  return {
    name: editing.account.name,
    emoji: resolveCategoryEmoji(editing.account.emoji),
    currency: editing.account.currency,
    balance: formatBalanceForInput(editing.balance.amount),
  }
}

type FormProps = { editing?: Editing; onDone: () => void; onDelete?: () => void }

function AccountForm({ editing, onDone, onDelete }: FormProps) {
  const id = useId()
  const [values, setValues] = useState(() => initialValues(editing))
  const [errors, setErrors] = useState<AccountFormErrors>({})
  const create = useCreateAccount()
  const update = useUpdateAccount()
  const save = editing ? update : create

  function change<K extends keyof AccountFormValues>(field: K, value: AccountFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    save.reset()
  }

  function finish(message: string) {
    onDone()
    toast.success(message)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = parseAccountForm(values)
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    const { name, emoji, currency, balance } = result.data
    if (editing) {
      const initialBalance = initialBalanceFor(balance, editing.account, editing.flows, todayIso())
      update.mutate(
        { account: editing.account, changes: { name, emoji, initialBalance } },
        { onSuccess: () => finish('Cuenta guardada') },
      )
    } else {
      // A new account has no movements: today's balance is its initial balance
      create.mutate(
        { name, emoji, currency, initialBalance: balance },
        { onSuccess: () => finish('Cuenta creada') },
      )
    }
  }

  const fieldId = (field: keyof AccountFormValues) => `${id}-${field}`
  const errorId = (field: keyof AccountFormValues) => `${id}-${field}-error`
  const describedBy = (field: keyof AccountFormValues) =>
    errors[field] ? errorId(field) : undefined

  return (
    <form aria-label="Cuenta" className="space-y-5" noValidate onSubmit={handleSubmit}>
      <FormField
        label="Nombre"
        htmlFor={fieldId('name')}
        error={errors.name}
        errorId={errorId('name')}
      >
        <Input
          id={fieldId('name')}
          placeholder="Ej: Mercado Pago"
          value={values.name}
          onChange={(event) => change('name', event.target.value)}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={describedBy('name')}
        />
      </FormField>

      {!editing && (
        <Segmented
          label="Moneda"
          options={CURRENCY_OPTIONS}
          value={values.currency}
          onChange={(currency) => change('currency', currency)}
          className="flex w-full"
        />
      )}

      <div className="space-y-2">
        <label htmlFor={fieldId('balance')} className="text-sm font-medium">
          {editing ? 'Saldo de hoy' : '¿Cuánto tenés hoy?'}
        </label>
        <div className="flex items-center gap-2 rounded-[20px] bg-surface py-2 pr-2 pl-4 focus-within:ring-3 focus-within:ring-ring/40">
          <span aria-hidden="true" className="font-mono text-xl text-muted-foreground">
            {SYMBOL[values.currency]}
          </span>
          <input
            id={fieldId('balance')}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={values.balance}
            onChange={(event) => change('balance', event.target.value)}
            aria-invalid={Boolean(errors.balance)}
            aria-describedby={`${fieldId('balance')}-hint ${describedBy('balance') ?? ''}`.trim()}
            className="w-0 min-w-0 flex-1 bg-transparent py-2 font-mono text-2xl font-medium outline-none placeholder:text-muted-foreground/60"
          />
        </div>
        <p id={`${fieldId('balance')}-hint`} className="text-sm text-muted-foreground">
          {editing
            ? 'Si no coincide con lo que tenés, corregilo: no se crea ningún movimiento.'
            : 'Puede quedar en 0 o ser negativo, por ejemplo con un descubierto.'}
        </p>
        {errors.balance && (
          <p id={errorId('balance')} className="text-sm text-destructive">
            {errors.balance}
          </p>
        )}
      </div>

      <div className="space-y-2.5">
        <p id={fieldId('emoji')} className="text-sm font-medium text-muted-foreground">
          Emoji
        </p>
        <EmojiPicker
          value={resolveCategoryEmoji(values.emoji)}
          onChange={(key) => change('emoji', key)}
          labelId={fieldId('emoji')}
        />
      </div>

      {save.isError && (
        <p role="alert" className="text-sm text-destructive">
          {save.error.message}
        </p>
      )}

      <DialogActions>
        {editing && onDelete && (
          <Button type="button" variant="destructive" className="mr-auto" onClick={onDelete}>
            <Icon name="delete" className="size-5" />
            Eliminar
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Guardando…' : editing ? 'Guardar' : 'Crear'}
        </Button>
      </DialogActions>
    </form>
  )
}
