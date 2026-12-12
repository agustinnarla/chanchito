import {
  formatAmountForInput,
  groupAccountsByCurrency,
  parseMovementForm,
  sortCategories,
  todayIso,
  type Account,
  type Category,
  type CategoryKind,
  type Currency,
  type Movement,
  type MovementFormErrors,
  type MovementFormValues,
  type MovementInput,
} from '@chanchito/core'
import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { CategoryPicker } from '@/components/CategoryPicker'
import { DialogActions } from '@/components/DialogActions'
import { FormField } from '@/components/FormField'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Props = {
  repeat?: boolean
  onRepeatChange?: (next: boolean) => void
  categories: Category[]
  /** Every account; archived ones are only offered if the movement already has it. */
  accounts: Account[]
  /** The account a new movement starts with. */
  defaultAccountId: string
  /** Movement being edited; undefined for a new one. */
  movement?: Movement
  saving: boolean
  saveError: string | null
  onSubmit: (input: MovementInput) => void
  onCancel: () => void
}

const KIND_OPTIONS = [
  { value: 'expense', label: 'Gasto' },
  { value: 'income', label: 'Ingreso' },
] as const satisfies readonly { value: CategoryKind; label: string }[]

const SYMBOL: Record<Currency, string> = { ARS: '$', USD: 'US$' }

const GROUP_LABELS: Record<Currency, string> = { ARS: 'Pesos', USD: 'Dólares' }

function initialValues(
  accounts: Account[],
  defaultAccountId: string,
  movement?: Movement,
): MovementFormValues {
  if (!movement) {
    const account = accounts.find((a) => a.id === defaultAccountId)
    return {
      amount: '',
      currency: account?.currency ?? 'ARS',
      occurredOn: todayIso(),
      categoryId: '',
      accountId: account?.id ?? '',
      description: '',
    }
  }
  return {
    amount: formatAmountForInput(movement.amount.amount),
    currency: movement.amount.currency,
    occurredOn: movement.occurredOn,
    categoryId: movement.category.id,
    accountId: movement.account.id,
    description: movement.description ?? '',
  }
}

export function MovementForm({
  repeat,
  onRepeatChange,
  categories,
  accounts,
  defaultAccountId,
  movement,
  saving,
  saveError,
  onSubmit,
  onCancel,
}: Props) {
  const id = useId()
  const [kind, setKind] = useState<CategoryKind>(movement?.category.kind ?? 'expense')
  const [values, setValues] = useState(() => initialValues(accounts, defaultAccountId, movement))
  const [errors, setErrors] = useState<MovementFormErrors>({})

  // Active accounts, plus the movement's own account if it was archived, by currency
  const accountGroups = groupAccountsByCurrency(
    accounts.map((a) => (a.id === movement?.account.id ? { ...a, archived: false } : a)),
  )

  // Active categories of the chosen kind, plus the movement's own category if it was archived.
  const options = sortCategories(
    categories.filter((c) => c.kind === kind && (!c.archived || c.id === movement?.category.id)),
  )

  function update<K extends keyof MovementFormValues>(field: K, value: MovementFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  function changeAccount(accountId: string) {
    const account = accounts.find((a) => a.id === accountId)
    setValues((current) => ({
      ...current,
      accountId,
      currency: account?.currency ?? current.currency,
    }))
    setErrors((current) => ({ ...current, accountId: undefined, amount: undefined }))
  }

  function changeKind(next: CategoryKind) {
    setKind(next)
    const current = categories.find((c) => c.id === values.categoryId)
    if (current && current.kind !== next) update('categoryId', '')
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (repeat && values.occurredOn && values.occurredOn < todayIso()) {
      setErrors({ occurredOn: 'Elegí hoy o una fecha futura.' })
      return
    }
    const result = parseMovementForm(values)
    if (result.ok) {
      onSubmit(result.data)
    } else {
      setErrors(result.errors)
    }
  }

  const fieldId = (field: string) => `${id}-${field}`
  const errorId = (field: keyof MovementFormValues) => `${id}-${field}-error`
  const describedBy = (field: keyof MovementFormValues) =>
    errors[field] ? errorId(field) : undefined

  return (
    <form aria-label="Movimiento" className="space-y-5" noValidate onSubmit={handleSubmit}>
      <Segmented
        label="Tipo"
        options={KIND_OPTIONS}
        value={kind}
        onChange={changeKind}
        className="flex w-full"
      />

      <div>
        <div className="flex items-center gap-2 rounded-[20px] bg-surface py-2 pr-2 pl-4 focus-within:ring-3 focus-within:ring-ring/40 sm:gap-3 sm:pl-5">
          <label htmlFor={fieldId('amount')} className="sr-only">
            Monto
          </label>
          <span aria-hidden="true" className="font-mono text-xl text-muted-foreground sm:text-2xl">
            {SYMBOL[values.currency]}
          </span>
          <input
            id={fieldId('amount')}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={values.amount}
            onChange={(event) => update('amount', event.target.value)}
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

      <FormField
        label="Cuenta"
        htmlFor={fieldId('account')}
        error={errors.accountId}
        errorId={errorId('accountId')}
      >
        <select
          id={fieldId('account')}
          value={values.accountId}
          onChange={(event) => changeAccount(event.target.value)}
          aria-invalid={Boolean(errors.accountId)}
          aria-describedby={describedBy('accountId')}
          className="h-12 w-full rounded-[16px] border border-input bg-transparent px-4 text-base"
        >
          {values.accountId === '' && <option value="">Elegí una cuenta</option>}
          {(['ARS', 'USD'] as const).map(
            (currency) =>
              accountGroups[currency].length > 0 && (
                <optgroup key={currency} label={GROUP_LABELS[currency]}>
                  {accountGroups[currency].map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </FormField>

      <div className="space-y-2.5">
        <p id={fieldId('category-label')} className="text-sm font-medium text-muted-foreground">
          Categoría
        </p>
        {options.length === 0 ? (
          <p className="rounded-[18px] bg-surface p-4 text-sm">
            No tenés categorías de {kind === 'expense' ? 'gasto' : 'ingreso'}.{' '}
            <Link to="/categorias" className="font-semibold underline" onClick={onCancel}>
              Crealas en Categorías
            </Link>
            .
          </p>
        ) : (
          <CategoryPicker
            key={kind}
            categories={options}
            value={values.categoryId}
            onChange={(categoryId) => update('categoryId', categoryId)}
            labelId={fieldId('category-label')}
            error={errors.categoryId}
            errorId={errorId('categoryId')}
          />
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <FormField
          label="Fecha"
          htmlFor={fieldId('date')}
          error={errors.occurredOn}
          errorId={errorId('occurredOn')}
        >
          <Input
            id={fieldId('date')}
            type="date"
            min={repeat ? todayIso() : undefined}
            value={values.occurredOn}
            onChange={(event) => update('occurredOn', event.target.value)}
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
            placeholder="Ej: Compra del mes"
            value={values.description}
            onChange={(event) => update('description', event.target.value)}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={describedBy('description')}
          />
        </FormField>
      </div>

      {onRepeatChange && (
        <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={repeat}
            disabled={saving}
            onChange={(e) => {
              onRepeatChange(e.target.checked)
              setErrors({})
            }}
          />
          Repetir todos los meses
        </label>
      )}
      {repeat && (
        <p className="rounded-2xl bg-surface p-3 text-sm">
          Se registrará cada mes desde la fecha elegida, en horario argentino. En meses cortos se
          usará el último día. El registro puede tardar un minuto.
        </p>
      )}
      {saveError && (
        <p role="alert" className="text-sm text-destructive">
          {saveError}
        </p>
      )}

      <DialogActions>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving || options.length === 0}>
          {saving ? 'Guardando…' : repeat ? 'Programar' : 'Guardar'}
        </Button>
      </DialogActions>
    </form>
  )
}
