import { formatDate, formatSignedMoney, todayIso } from '@chanchito/core'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Alert, AppState, View } from 'react-native'
import { AppText } from '@/components/AppText'
import { Button } from '@/components/Button'
import { useTheme } from '@/theme/use-theme'
import { wallet, type NoticeOutcome, type Payment, type PaymentDiagnostics } from './wallet'

type Reader =
  | { kind: 'missing' }
  | { kind: 'failed' }
  | {
      kind: 'ready'
      enabled: boolean
      granted: boolean
      pending: Payment[]
      /** 'unsupported' on a phone with an older module, which can't tell. */
      diagnostics: PaymentDiagnostics | 'unsupported' | 'failed'
    }

const CONNECTION = {
  unknown: 'Esperando conexión',
  disconnected: 'Servicio desconectado, esperando conexión',
  connected: 'Lectura conectada',
}

const OUTCOMES: Record<NoticeOutcome, string> = {
  accepted: 'Se creó una propuesta para revisar.',
  repeated: 'Ya se había procesado.',
  group_summary: 'Era un resumen de varios avisos.',
  no_text: 'El aviso no tenía texto.',
  not_confirmed: 'No confirmaba un pago.',
  excluded: 'Parecía otro tipo de aviso, no un pago.',
  no_amount: 'No encontramos un importe en pesos.',
  multiple_amounts: 'Tenía más de un importe.',
}

/** A newer module could report an outcome this version doesn't know. */
const outcomeText = (outcome: NoticeOutcome | null) =>
  (outcome && OUTCOMES[outcome]) || 'No se pudo interpretar.'

/** 'dd/mm/aaaa hh:mm', in the phone's time. */
function formatDateTime(timestamp: number) {
  const date = new Date(timestamp)
  const time = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0'))
  return `${formatDate(todayIso(date))} ${time.join(':')}`
}

function readDiagnostics(user: string) {
  if (!wallet?.diagnostics) return 'unsupported'
  try {
    return wallet.diagnostics(user)
  } catch {
    return 'failed'
  }
}

function readReader(user: string): Reader {
  if (!wallet) return { kind: 'missing' }
  try {
    const state = wallet.read(user)
    const diagnostics = state.enabled ? readDiagnostics(user) : 'unsupported'
    return { kind: 'ready', ...state, diagnostics }
  } catch {
    return { kind: 'failed' }
  }
}

/** The reader's state in words; the order of the checks matters. */
function statusOf(reader: Reader): { text: string; error?: boolean } {
  if (reader.kind === 'missing')
    return { text: 'Necesitás la versión de Android con el lector de pagos.' }
  if (reader.kind === 'failed')
    return { text: 'No pudimos consultar la lectura de pagos.', error: true }
  if (!reader.enabled) return { text: 'La lectura de pagos está desactivada.' }
  if (!reader.granted) return { text: 'Falta el permiso de Android para leer notificaciones.' }
  if (reader.diagnostics === 'unsupported')
    return { text: 'Esta versión no puede confirmar si la lectura está conectada.' }
  if (reader.diagnostics === 'failed')
    return { text: 'No pudimos comprobar la conexión.', error: true }
  return { text: CONNECTION[reader.diagnostics.connection] }
}

/**
 * Payments detected in Galicia's and Mercado Pago's notifications. Mount it with `key={user}`, so
 * what was read for one user is never shown to another.
 */
export function PaymentReader({ user }: { user: string }) {
  const { colors } = useTheme()
  const [reader, setReader] = useState(() => readReader(user))
  const [actionError, setActionError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const refresh = useCallback(() => setReader(readReader(user)), [user])
  useFocusEffect(
    useCallback(() => {
      refresh()
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') refresh()
      })
      return () => sub.remove()
    }, [refresh]),
  )

  /** Runs a change in the native module, says if it failed and reads the state again. */
  function run(failure: string, action: () => void) {
    let done = true
    setActionError(null)
    try {
      action()
    } catch {
      done = false
      setActionError(failure)
    }
    refresh()
    return done
  }
  function reread() {
    setActionError(null)
    refresh()
  }
  const openSettings = () =>
    run('No pudimos abrir los ajustes de Android.', () => wallet?.settings())

  const status = statusOf(reader)
  const state = reader.kind === 'ready' ? reader : null
  const connection = typeof state?.diagnostics === 'object' ? state.diagnostics.connection : null
  const card = { padding: 16, borderRadius: 22, gap: 8, backgroundColor: colors.surfaceLow }

  return (
    <>
      <AppText weight="bold">Galicia y Mercado Pago</AppText>
      <AppText muted>
        Android permite leer las notificaciones de todas las apps. Chanchito filtra las de estas dos
        billeteras y guarda en este teléfono hasta 100 avisos de pago en pesos con origen, fecha,
        importe y comercio cuando se reconoce. Revisalos antes de guardarlos para evitar duplicados.
      </AppText>
      <AppText
        accessibilityRole={status.error ? 'alert' : undefined}
        accessibilityLiveRegion="polite"
        color={status.error ? colors.destructive : undefined}
      >
        {status.text}
      </AppText>
      {status.error && <Button variant="tonal" label="Reintentar" onPress={reread} />}
      {actionError && (
        <AppText accessibilityRole="alert" color={colors.destructive}>
          {actionError}
        </AppText>
      )}
      {state && !state.enabled && (
        <Button
          variant="tonal"
          label="Activar lectura de pagos"
          onPress={() => {
            if (!user) return
            const enabled = run('No pudimos activar la lectura de pagos.', () =>
              wallet?.enable(user),
            )
            if (enabled && !state.granted) openSettings()
          }}
        />
      )}
      {state?.enabled && !state.granted && (
        <>
          <AppText muted>
            Si Android no te deja activarlo: Ajustes &gt; Apps &gt; Chanchito &gt; tres puntitos
            &gt; Permitir ajustes restringidos. Después volvé a abrir los ajustes de notificaciones.
          </AppText>
          <Button variant="tonal" label="Abrir ajustes de Android" onPress={openSettings} />
        </>
      )}
      {state?.enabled && state.granted && connection !== null && connection !== 'connected' && (
        <>
          <AppText muted>Android se encarga de la conexión.</AppText>
          <AppText muted>
            En teléfonos Xiaomi, revisá que Chanchito tenga permitido el inicio automático.
          </AppText>
          <Button variant="tonal" label="Actualizar estado" onPress={reread} />
        </>
      )}
      {state?.enabled && (
        <>
          {state.pending.length === 0 && (
            <AppText muted>
              {state.granted && connection === 'connected'
                ? 'Sin pagos pendientes de revisión.'
                : 'No hay avisos guardados. Puede que falten pagos mientras la lectura no esté conectada.'}
            </AppText>
          )}
          {state.pending.map((p) => (
            <View key={p.id} style={card}>
              <AppText weight="bold">
                {p.merchant || p.source} · {formatDate(todayIso(new Date(p.timestamp)))}
              </AppText>
              <AppText mono>{formatSignedMoney({ amount: -p.cents, currency: 'ARS' })}</AppText>
              <Button
                label="Revisar pago"
                onPress={() => router.push({ pathname: '/movimiento', params: { pago: p.id } })}
              />
              <Button
                label="Descartar"
                variant="text"
                onPress={() =>
                  run('No pudimos descartar el aviso.', () => wallet?.dismiss(user, p.id))
                }
              />
            </View>
          ))}
          <Button
            label="Desactivar y borrar pendientes"
            variant="text"
            onPress={() =>
              Alert.alert(
                '¿Borrar los pendientes?',
                'La lectura se detendrá. Podés quitar el permiso en Android.',
                [
                  { text: 'Volver', style: 'cancel' },
                  {
                    text: 'Desactivar',
                    onPress: () =>
                      run('No pudimos desactivar la lectura de pagos.', () =>
                        wallet?.disablePayments(),
                      ),
                  },
                ],
              )
            }
          />
        </>
      )}
      {state?.granted && (
        <Button label="Permisos de Android" variant="text" onPress={openSettings} />
      )}
      {state?.enabled && typeof state.diagnostics === 'object' && (
        <>
          <Button
            label={expanded ? 'Ocultar diagnóstico' : 'Ver diagnóstico'}
            expanded={expanded}
            variant="text"
            onPress={() => setExpanded(!expanded)}
          />
          {expanded &&
            state.diagnostics.sources.map((s) => (
              <View key={s.source} style={card}>
                <AppText weight="bold">{s.source}</AppText>
                {s.lastNoticeAt === null ? (
                  <AppText>Todavía no llegó ningún aviso.</AppText>
                ) : (
                  <>
                    <AppText muted>Último aviso: {formatDateTime(s.lastNoticeAt)}</AppText>
                    <AppText>{outcomeText(s.lastOutcome)}</AppText>
                  </>
                )}
              </View>
            ))}
        </>
      )}
    </>
  )
}
