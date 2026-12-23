import {
  currentMonth,
  formatAmountForInput,
  todayIso,
  defaultAccountId,
  parseMonth,
  type Account,
  type Category,
  type Movement,
  type MovementInput,
} from '@chanchito/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth-context'
import { monthlyApi } from '@/data/api'
import { PaymentHints } from '@/features/planner/PaymentHints'
import { finishSaving, startSaving, useSavingPayments } from '@/features/planner/saving-payments'
import { wallet, type Payment } from '@/features/planner/wallet'
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { ActivityIndicator, Alert, ScrollView, StyleSheet, ToastAndroid, View } from 'react-native'
import { AppText } from '@/components/AppText'
import { Button } from '@/components/Button'
import { IconButton } from '@/components/IconButton'
import { Screen } from '@/components/Screen'
import { useAccounts, useLastUsedAccountId } from '@/features/accounts/hooks'
import { useCategories } from '@/features/categories/hooks'
import { useTheme } from '@/theme/use-theme'
import { useCreateMovement, useDeleteMovement, useMovements, useUpdateMovement } from './hooks'
import { initialValues, MovementForm } from './MovementForm'

/**
 * New movement, or editing one. Keyed by user, so what was read or typed for one is never shown, or
 * saved, for another.
 */
export function MovementScreen() {
  const user = useAuth().session?.user.id ?? ''
  return <MovementContent key={user} user={user} />
}

/**
 * New movement, or editing one: `/movimiento?id=<id>&mes=<aaaa-mm>` (the month says where to find
 * it). Full screen; Back with changes asks before discarding them.
 */
function MovementContent({ user }: { user: string }) {
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ id?: string; mes?: string; fijo?: string; pago?: string }>()
  const month = parseMonth(params.mes, currentMonth())
  const categories = useCategories()
  const accounts = useAccounts()
  const lastUsed = useLastUsedAccountId()
  const movements = useMovements(month)
  const editing = params.id !== undefined
  const movement = editing ? movements.data?.find((m) => m.id === params.id) : undefined

  const monthly = !editing && params.fijo === '1' && !params.pago
  const reviewing = !editing && !!params.pago
  // Read once per screen (and on retry), so a later failure never replaces an open form.
  const [inbox, setInbox] = useState(() => readPending(user, reviewing))
  // A save sent from a screen that was left: wait for it, so the notice isn't saved twice.
  const [startedHere, setStartedHere] = useState(false)
  const beingSaved = useSavingPayments(user)
  const waiting = reviewing && !startedHere && beingSaved.has(params.pago ?? '')
  const [wasWaiting, setWasWaiting] = useState(waiting)
  if (waiting !== wasWaiting) {
    setWasWaiting(waiting)
    if (!waiting) setInbox(readPending(user, reviewing))
  }
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const pending = inbox ?? []
  const payment = pending.find((p) => p.id === params.pago)
  const title = editing
    ? 'Editar movimiento'
    : monthly
      ? 'Nuevo fijo'
      : payment || (reviewing && !inbox)
        ? 'Revisar pago'
        : 'Nuevo movimiento'
  const loading =
    categories.isPending ||
    accounts.isPending ||
    (editing ? movements.isPending : lastUsed.isPending)
  // Accounts' error only without data: a failed refetch keeps the form and what was typed
  const error =
    categories.error ??
    (accounts.data ? null : accounts.error) ??
    (editing ? movements.error : null)
  const noAccounts = !editing && !accounts.data?.some((a) => !a.archived)

  return (
    <Screen>
      <View style={styles.header}>
        <IconButton
          icon="close"
          label="Cerrar"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
        <AppText accessibilityRole="header" size="title" weight="bold">
          {title}
        </AppText>
      </View>
      {loading ? (
        <ActivityIndicator
          accessibilityLabel="Cargando…"
          color={colors.primary}
          style={styles.state}
        />
      ) : error ? (
        <View accessibilityRole="alert" style={styles.state}>
          <AppText color={colors.destructive}>{error.message}</AppText>
          <Button
            label="Reintentar"
            variant="tonal"
            onPress={() => {
              void categories.refetch()
              void accounts.refetch()
              if (editing) void movements.refetch()
            }}
          />
        </View>
      ) : editing && !movement ? (
        <AppText muted style={styles.state}>
          No encontramos ese movimiento. Puede que se haya eliminado.
        </AppText>
      ) : params.pago && !inbox ? (
        <View style={styles.state}>
          <AppText accessibilityRole="alert" color={colors.destructive}>
            No pudimos abrir el pago.
          </AppText>
          <Button
            label="Reintentar"
            variant="tonal"
            onPress={() => setInbox(readPending(user, reviewing))}
          />
        </View>
      ) : waiting ? (
        <AppText accessibilityLiveRegion="polite">Este pago se está guardando.</AppText>
      ) : params.pago && !payment ? (
        <AppText>Este pago ya no está pendiente.</AppText>
      ) : payment && !accounts.data?.some((a) => !a.archived && a.currency === 'ARS') ? (
        <AppText>Necesitás una cuenta activa en pesos.</AppText>
      ) : noAccounts ? (
        <AppText muted style={styles.state}>
          Creá una cuenta desde la web: cada movimiento sale de una o entra a una.
        </AppText>
      ) : (
        <Editor
          monthly={monthly}
          pending={pending}
          payment={payment}
          user={user}
          categories={categories.data ?? []}
          accounts={accounts.data ?? []}
          // If the last used account can't be loaded, start with the first one
          defaultAccountId={defaultAccountId(accounts.data ?? [], lastUsed.data ?? null)}
          movement={movement}
          mounted={mounted}
          onSavingPayment={() => setStartedHere(true)}
        />
      )}
    </Screen>
  )
}

/** Pending payments to review, or null when the phone's inbox can't be read. */
function readPending(user: string, reviewing: boolean): Payment[] | null {
  if (!reviewing) return []
  try {
    return wallet?.read(user).pending ?? []
  } catch {
    return null
  }
}

type EditorProps = {
  categories: Category[]
  accounts: Account[]
  defaultAccountId: string
  monthly: boolean
  pending: Payment[]
  payment?: Payment
  user: string
  movement?: Movement
  /** False once the screen is gone, even if a request of its own is still in flight. */
  mounted: RefObject<boolean>
  onSavingPayment: () => void
}

function Editor({
  monthly,
  payment,
  pending,
  user,
  categories,
  accounts,
  defaultAccountId,
  movement,
  mounted,
  onSavingPayment,
}: EditorProps) {
  const [initial] = useState(() => {
    if (!payment) return initialValues(accounts, defaultAccountId, movement)
    const pesos = accounts.filter((a) => !a.archived && a.currency === 'ARS')
    return {
      ...initialValues(
        pesos,
        pesos.find((a) => a.name.trim().toLowerCase() === payment.source.toLowerCase())?.id ??
          pesos.find((a) => a.id === defaultAccountId)?.id ??
          pesos[0]?.id ??
          '',
      ),
      amount: formatAmountForInput(payment.cents),
      occurredOn: todayIso(new Date(payment.timestamp)),
      description: payment.merchant || payment.source,
    }
  })
  const client = useQueryClient()
  const schedule = useMutation({
    mutationFn: monthlyApi.schedule,
    onSuccess: () => client.invalidateQueries({ queryKey: ['monthly'] }),
  })
  const [values, setValues] = useState(initial)
  const [done, setDone] = useState(false)
  const create = useCreateMovement()
  const update = useUpdateMovement()
  const remove = useDeleteMovement()
  const save = monthly ? schedule : movement ? update : create
  const dirty = JSON.stringify(values) !== JSON.stringify(initial)
  // State only changes on the next render: these are read by events that can arrive before it.
  const submitting = useRef(false)
  const saved = useRef(false)
  const left = useRef(false)
  const noun = monthly ? 'fijo' : 'movimiento'

  const disablePrevention = usePreventRemove((dirty || save.isPending) && !done, ({ repeat }) => {
    const leave = () => {
      setDone(true)
      repeat()
    }
    if (submitting.current) {
      Alert.alert(
        'Todavía se está guardando',
        `Si salís ahora, el ${noun} puede guardarse igual.`,
        [
          { text: 'Esperar', style: 'cancel' },
          {
            text: 'Salir igual',
            onPress: () => {
              // Saved while the dialog was open: the screen already closed itself.
              if (saved.current) return
              // Failed while the dialog was open: leaving hides the form's error, so say it.
              if (!submitting.current) sayItFailed()
              left.current = true
              leave()
            },
          },
        ],
      )
      return
    }
    Alert.alert('¿Descartar los cambios?', 'Lo que escribiste no se va a guardar.', [
      { text: 'Seguir editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: leave },
    ])
  })

  function sayItFailed() {
    ToastAndroid.show(`No se pudo guardar el ${noun}.`, ToastAndroid.LONG)
  }

  /** Says what happened and closes the screen, unless it was already left. */
  function finish(message: string, duration: number = ToastAndroid.SHORT) {
    ToastAndroid.show(message, duration)
    if (left.current || !mounted.current) return
    setDone(true)
    disablePrevention()
    if (router.canGoBack()) router.back()
    else router.replace('/')
  }

  function onSaved() {
    saved.current = true
    if (monthly) {
      finish('Fijo programado')
      return
    }
    if (!payment) {
      finish('Movimiento guardado')
      return
    }
    let dismissed = true
    try {
      wallet?.dismiss(user, payment.id)
    } catch {
      dismissed = false
    }
    finishSaving(user, payment.id)
    if (dismissed) finish('Movimiento guardado')
    else
      finish(
        'Movimiento guardado. No pudimos quitar el aviso: descartalo desde Fijos y pagos.',
        ToastAndroid.LONG,
      )
  }

  function onSaveFailed() {
    submitting.current = false
    if (payment) finishSaving(user, payment.id)
    // On screen, the form shows the error itself.
    if (left.current || !mounted.current) sayItFailed()
  }

  function submit(input: MovementInput) {
    // Never two movements from one form: only a failure lets it send again.
    if (submitting.current) return
    submitting.current = true
    if (payment) {
      onSavingPayment()
      startSaving(user, payment.id)
    }
    // Promises, not mutate's callbacks: those don't run once the screen is gone.
    const request = monthly
      ? schedule.mutateAsync(input)
      : movement
        ? update.mutateAsync({ id: movement.id, input })
        : create.mutateAsync(input)
    void request.then(onSaved, onSaveFailed)
  }

  function confirmDelete() {
    if (!movement) return
    Alert.alert('¿Eliminar este movimiento?', 'No se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () =>
          remove.mutate(movement.id, { onSuccess: () => finish('Movimiento eliminado') }),
      },
    ])
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {monthly && (
        <AppText muted style={{ marginBottom: 16 }}>
          Se registrará cada mes desde la fecha elegida, en horario argentino. Si el día no existe,
          se usará el último del mes. Puede tardar un minuto.
        </AppText>
      )}
      {payment && (
        <AppText muted style={{ marginBottom: 16 }}>
          Aviso de {payment.source}. Revisá el monto, la cuenta y si ya lo registraste.
        </AppText>
      )}
      {payment && (
        <PaymentHints
          source={payment.source}
          categories={categories}
          values={values}
          choose={(categoryId) => setValues({ ...values, categoryId })}
          others={pending.filter((p) => p.id !== payment.id)}
        />
      )}
      <MovementForm
        monthly={monthly}
        payment={!!payment}
        categories={categories}
        accounts={payment ? accounts.filter((a) => a.currency === 'ARS') : accounts}
        movement={movement}
        values={values}
        onValuesChange={setValues}
        saving={save.isPending}
        saveError={(save.error ?? remove.error)?.message ?? null}
        onSubmit={submit}
        onDelete={movement ? confirmDelete : undefined}
        deleting={remove.isPending}
      />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 },
  content: { paddingVertical: 8, paddingBottom: 32 },
  state: { paddingVertical: 32, gap: 12, alignItems: 'flex-start' },
})
