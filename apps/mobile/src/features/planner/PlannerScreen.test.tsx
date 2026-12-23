import { screen, userEvent, act } from '@testing-library/react-native'
import { Alert, AppState, ToastAndroid, type AlertButton } from 'react-native'
import { monthlyApi } from '@/data/api'
import { fakeData } from '@/test/fake-data'
import { renderApp } from '@/test/render-app'
import { fakeAuth, fakeSession } from '@/test/fake-supabase-auth'
import { setToday } from '@/test/clock'
import { wallet, type NoticeOutcome, type PaymentDiagnostics } from './wallet'

const payment = {
  id: 'notice',
  source: 'Galicia',
  timestamp: new Date(2026, 9, 14, 17).getTime(),
  cents: 12345,
}
beforeEach(() => {
  setToday(new Date(2026, 9, 15, 12))
  jest.spyOn(ToastAndroid, 'show').mockImplementation(() => undefined)
  fakeData.reset({
    accounts: [{ name: 'Banco', currency: 'ARS' }],
    categories: [
      { name: 'Sueldo', kind: 'income' },
      { name: 'Comida', kind: 'expense' },
    ],
  })
})
afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
  if (wallet)
    jest.mocked(wallet.read).mockReturnValue({ enabled: false, granted: false, pending: [] })
})
async function press(name: string | RegExp) {
  await userEvent.press(await screen.findByRole('button', { name }))
}
async function open() {
  await renderApp()
  await press('Fijos y pagos')
}
it.each([
  ['Ingreso', 'Sueldo'],
  ['Gasto', 'Comida'],
])('programa un %s sin alterar el saldo al guardar', async (kind, category) => {
  await open()
  await press('Programar un fijo')
  await userEvent.press(await screen.findByRole('radio', { name: kind }))
  await userEvent.type(screen.getByLabelText('Monto'), '123,45')
  await userEvent.press(screen.getByRole('radio', { name: category }))
  await press('Programar')
  expect(monthlyApi.schedule).toHaveBeenCalledWith(
    expect.objectContaining({
      amount: { amount: 12345, currency: 'ARS' },
      occurredOn: '2026-10-15',
    }),
    expect.anything(),
  )
  expect(fakeData.movements()).toHaveLength(0)
})
it('cancela un fijo solo después de confirmar', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
  jest.mocked(monthlyApi.list).mockResolvedValueOnce([
    {
      id: 'rule',
      account_id: 'a',
      amount: 2500,
      currency: 'ARS',
      starts_on: '2026-10-31',
      next_on: '2026-11-30',
      description: null,
      category: { name: 'Comida', kind: 'expense', archived_at: null },
      account: { name: 'Banco', archived_at: null },
    },
  ])
  await open()
  expect(await screen.findByText(/30\/11\/2026/)).toBeOnTheScreen()
  await press('Dejar de repetir')
  expect(monthlyApi.cancel).not.toHaveBeenCalled()
  const buttons = alert.mock.lastCall?.[2] as AlertButton[]
  await act(async () => buttons[1]?.onPress?.())
  expect(monthlyApi.cancel).toHaveBeenCalledWith('rule', expect.anything())
})
it('pide permiso únicamente tras la selección explícita', async () => {
  await open()
  expect(wallet?.enable).not.toHaveBeenCalled()
  await press('Activar lectura de pagos')
  expect(wallet?.enable).toHaveBeenCalledWith('user-1')
  expect(wallet?.settings).toHaveBeenCalled()
  await act(async () => fakeAuth.expire())
  expect(wallet?.resetUnless).toHaveBeenLastCalledWith('')
})
it('revisa y guarda el pago en pesos con su fecha original', async () => {
  if (!wallet) throw new Error()
  jest.mocked(wallet.read).mockReturnValue({ enabled: true, granted: true, pending: [payment] })
  await open()
  await press(/^Revisar pago, /)
  expect(await screen.findByDisplayValue('123,45')).toBeOnTheScreen()
  expect(fakeData.movements()).toHaveLength(0)
  await userEvent.press(screen.getByRole('radio', { name: 'Comida' }))
  await press('Guardar')
  expect(fakeData.movements().at(-1)).toMatchObject({
    occurredOn: '2026-10-14',
    description: 'Galicia',
    amount: { amount: 12345, currency: 'ARS' },
  })
  expect(wallet.dismiss).toHaveBeenCalledWith('user-1', 'notice')
})
it('descarta un aviso sin crear movimientos', async () => {
  if (!wallet) throw new Error()
  jest.mocked(wallet.read).mockReturnValue({ enabled: true, granted: true, pending: [payment] })
  await open()
  await press(/^Descartar, /)
  expect(wallet.dismiss).toHaveBeenCalledWith('user-1', 'notice')
  expect(fakeData.movements()).toHaveLength(0)
})
it('no convierte a dólares un pago detectado en pesos', async () => {
  if (!wallet) throw new Error()
  fakeData.reset({ accounts: [{ name: 'Dólares', currency: 'USD' }] })
  jest.mocked(wallet.read).mockReturnValue({ enabled: true, granted: true, pending: [payment] })
  await open()
  await press(/^Revisar pago, /)
  expect(await screen.findByText('Necesitás una cuenta activa en pesos.')).toBeOnTheScreen()
  expect(wallet.dismiss).not.toHaveBeenCalled()
})
it('avisa si un ingreso está pausado por la cuenta archivada', async () => {
  jest.mocked(monthlyApi.list).mockResolvedValueOnce([
    {
      id: 'rule',
      account_id: 'a',
      amount: 5000,
      currency: 'USD',
      starts_on: '2026-10-01',
      next_on: '2026-11-01',
      description: 'Honorarios',
      category: { name: 'Trabajo', kind: 'income', archived_at: null },
      account: { name: 'Banco', archived_at: '2026-10-03' },
    },
  ])
  await open()
  expect(await screen.findByText('Pausado por cuenta o categoría archivada')).toBeOnTheScreen()
  expect(screen.getByText('+US$ 50,00')).toBeOnTheScreen()
})
it('permite desactivar la lectura desde la bandeja vacía', async () => {
  if (!wallet) throw new Error()
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
  jest.mocked(wallet.read).mockReturnValue({ enabled: true, granted: true, pending: [] })
  await open()
  await press('Permisos de Android')
  expect(wallet.settings).toHaveBeenCalled()
  await press('Desactivar y borrar pendientes')
  const buttons = alert.mock.lastCall?.[2] as AlertButton[]
  await act(async () => buttons[1]?.onPress?.())
  expect(wallet?.disablePayments).toHaveBeenCalled()
})
it('projects a shortfall and shares the estimate only after opting in', async () => {
  const [account] = await fakeData.accountsApi.listAccounts()
  if (!account) throw new Error('Missing account')
  jest.mocked(monthlyApi.list).mockResolvedValueOnce([
    {
      id: 'gas',
      account_id: account.id,
      amount: 2500,
      currency: 'ARS',
      starts_on: '2026-10-31',
      next_on: '2026-10-31',
      description: 'Gas',
      category: { name: 'Comida', kind: 'expense', archived_at: null },
      account: { name: 'Banco', archived_at: null },
    },
  ])
  await open()
  await press('Calendario financiero')
  expect(await screen.findByText(/Saldo negativo/)).toBeOnTheScreen()
  expect(wallet?.updateWidget).not.toHaveBeenCalled()
  await press('Mostrar estimado en el widget')
  expect(wallet?.updateWidget).toHaveBeenCalledWith('user-1', '$ 0,00', '2026-10-15')
  await press('Siguiente')
  expect(await screen.findByText(/30\/11\/2026/)).toBeOnTheScreen()
  await press('Ocultar importe del widget')
  expect(wallet?.setWidgetVisible).toHaveBeenLastCalledWith('user-1', false)
})
it('suggests the merchant category and flags a duplicate without saving', async () => {
  if (!wallet) throw new Error()
  fakeData.reset({
    categories: [{ name: 'Comida', kind: 'expense' }],
    movements: ['2026-09-14', '2026-10-14'].map((occurredOn) => ({
      category: 'Comida',
      description: 'Café',
      occurredOn,
      amount: 12345,
    })),
  })
  jest
    .mocked(wallet.read)
    .mockReturnValue({ enabled: true, granted: true, pending: [{ ...payment, merchant: 'Café' }] })
  await open()
  await press(/^Revisar pago, /)
  expect(await screen.findByText(/Posible duplicado/)).toBeOnTheScreen()
  await press('Usar categoría habitual · Comida')
  expect(screen.getByRole('radio', { name: 'Comida' })).toBeChecked()
  expect(fakeData.movements()).toHaveLength(2)
})

it('updates a visible widget when opening home and compares equivalent periods', async () => {
  if (!wallet) throw new Error()
  jest.mocked(wallet.widgetEnabled).mockReturnValue(true)
  try {
    fakeData.reset({
      categories: [{ name: 'Comida', kind: 'expense' }],
      movements: [
        { category: 'Comida', occurredOn: '2026-09-05', amount: 10000 },
        { category: 'Comida', occurredOn: '2026-10-05', amount: 8000 },
      ],
    })
    await renderApp()
    expect(await screen.findByText(/20% menos en Comida/)).toBeOnTheScreen()
    await screen.findByText('Octubre 2026')
    expect(wallet.updateWidget).toHaveBeenCalledWith('user-1', '$ 0,00', '2026-10-15')
  } finally {
    jest.mocked(wallet.widgetEnabled).mockReturnValue(false)
  }
})

it('lets the user hide the widget offline and reloads the agenda on retry', async () => {
  if (!wallet) throw new Error()
  jest.mocked(wallet.widgetEnabled).mockReturnValue(true)
  try {
    fakeData.setOffline(true)
    await open()
    await press('Calendario financiero')
    await press('Ocultar importe del widget')
    expect(wallet.setWidgetVisible).toHaveBeenCalledWith('user-1', false)
    fakeData.setOffline(false)
    await press('Reintentar calendario')
    expect(await screen.findByText(/No hay movimientos pendientes/)).toBeOnTheScreen()
    await press('Volver a fijos y pagos')
    expect(await screen.findByText('Movimientos mensuales')).toBeOnTheScreen()
  } finally {
    jest.mocked(wallet.widgetEnabled).mockReturnValue(false)
  }
})

it('shows a future income and positive closing balance separately in dollars', async () => {
  fakeData.reset({
    accounts: [{ name: 'Caja', currency: 'USD' }],
    categories: [{ name: 'Cobro', kind: 'income' }],
    movements: [
      {
        account: 'Caja',
        currency: 'USD',
        category: 'Cobro',
        amount: 15000,
        occurredOn: '2026-11-02',
      },
    ],
  })
  await open()
  await press('Calendario financiero')
  await press('Siguiente')
  expect(await screen.findByText('Saldo al cierre · US$ 150,00')).toBeOnTheScreen()
  await press('Anterior')
  expect(screen.getByRole('button', { name: 'Mostrar estimado en el widget' })).toBeDisabled()
})

it('flags a potential transfer and repeated merchant payments without creating a rule', async () => {
  if (!wallet) throw new Error()
  fakeData.reset({
    accounts: [{ name: 'Galicia' }, { name: 'Banco' }],
    categories: [{ name: 'Servicios', kind: 'expense' }],
    movements: ['2026-08-14', '2026-09-14'].map((occurredOn) => ({
      occurredOn,
      account: 'Banco',
      category: 'Servicios',
      amount: payment.cents,
      description: 'Streaming',
    })),
    transfers: [{ from: 'Galicia', to: 'Banco', occurredOn: '2026-10-14', amount: payment.cents }],
  })
  jest.mocked(wallet.read).mockReturnValue({
    enabled: true,
    granted: true,
    pending: [{ ...payment, merchant: 'Streaming' }],
  })
  await open()
  await press(/^Revisar pago, /)
  expect(await screen.findByText(/Puede ser una transferencia/)).toBeOnTheScreen()
  expect(await screen.findByText(/Si es una suscripción/)).toBeOnTheScreen()
  expect(monthlyApi.schedule).not.toHaveBeenCalled()
})

describe('lectura de pagos', () => {
  const when = new Date(2026, 0, 10, 14, 32).getTime()
  const notice = {
    id: 'a',
    source: 'Galicia',
    merchant: 'Café Prueba',
    cents: 123456,
    timestamp: when,
  }
  const name = 'Café Prueba, Galicia, $ 1.234,56, 10/01/2026 14:32'
  const EMPTY_CONNECTED = 'Sin pagos pendientes de revisión.'
  const EMPTY_UNKNOWN =
    'No hay avisos guardados. Puede que falten pagos mientras la lectura no esté conectada.'

  // Kept from the start: two tests take the module, or one of its functions, away.
  const reader = wallet
  if (!reader?.diagnostics) throw new Error('Missing wallet mock')
  const mocks = {
    read: jest.mocked(reader.read),
    diagnostics: jest.mocked(reader.diagnostics),
    enable: jest.mocked(reader.enable),
    settings: jest.mocked(reader.settings),
    dismiss: jest.mocked(reader.dismiss),
    disable: jest.mocked(reader.disablePayments),
  }
  const native = () => mocks
  const inbox = (pending = [notice], granted = true) => ({ enabled: true, granted, pending })
  const diagnosis = (
    connection: PaymentDiagnostics['connection'] = 'connected',
    sources: PaymentDiagnostics['sources'] = [
      { source: 'Galicia', lastNoticeAt: null, lastOutcome: null },
      { source: 'Mercado Pago', lastNoticeAt: null, lastOutcome: null },
    ],
  ) => ({ connection, sources })
  const fail = () => {
    throw new Error('native')
  }

  let listeners: ((state: 'active') => void)[]
  beforeEach(() => {
    listeners = []
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener as (state: 'active') => void)
      return { remove: () => (listeners = listeners.filter((l) => l !== listener)) }
    })
    native().diagnostics.mockReturnValue(diagnosis())
  })
  afterEach(() => {
    reader.diagnostics = mocks.diagnostics
    const { read, diagnostics, enable, settings, dismiss, disable } = native()
    for (const fn of [enable, settings, dismiss, disable]) fn.mockReset()
    read.mockReset().mockReturnValue({ enabled: false, granted: false, pending: [] })
    diagnostics.mockReset().mockReturnValue(diagnosis())
  })

  const foreground = () => act(async () => listeners.forEach((listener) => listener('active')))
  const forbidden = () => expect(screen.queryByText(/Google Wallet|Reconectar/i)).toBeNull()

  it('dice que falta la versión con el lector si no está el módulo', async () => {
    jest.replaceProperty(jest.requireMock('./wallet'), 'wallet', null)
    await open()

    expect(
      await screen.findByText('Necesitás la versión de Android con el lector de pagos.'),
    ).toBeOnTheScreen()
    forbidden()
  })

  it('permite reintentar si no puede leer', async () => {
    native().read.mockImplementation(fail)
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos consultar la lectura de pagos.',
    )
    forbidden()

    native().read.mockReturnValue(inbox())
    await press('Reintentar')

    expect(await screen.findByText('Lectura conectada')).toBeOnTheScreen()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ofrece activar la lectura inactiva, sin abrir ajustes si ya hay permiso', async () => {
    native().read.mockReturnValue({ enabled: false, granted: true, pending: [] })
    await open()
    expect(await screen.findByText('La lectura de pagos está desactivada.')).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Ver diagnóstico' })).toBeNull()
    forbidden()

    await press('Activar lectura de pagos')

    expect(native().enable).toHaveBeenCalledWith('user-1')
    expect(native().settings).not.toHaveBeenCalled()
  })

  it('pide el permiso, explica cómo destrabarlo y muestra los pendientes', async () => {
    native().read.mockReturnValue(inbox([notice], false))
    await open()

    expect(
      await screen.findByText('Falta el permiso de Android para leer notificaciones.'),
    ).toBeOnTheScreen()
    expect(screen.getByText(/Permitir ajustes restringidos/)).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: `Revisar pago, ${name}` })).toBeOnTheScreen()
    expect(screen.queryByText(/Xiaomi/)).toBeNull()
    forbidden()

    await press('Abrir ajustes de Android')

    expect(native().settings).toHaveBeenCalled()
    expect(native().enable).not.toHaveBeenCalled()
  })

  it('no deduce la conexión del permiso con un módulo anterior', async () => {
    delete reader.diagnostics
    native().read.mockReturnValue(inbox([]))
    await open()

    expect(
      await screen.findByText('Esta versión no puede confirmar si la lectura está conectada.'),
    ).toBeOnTheScreen()
    expect(screen.getByText(EMPTY_UNKNOWN)).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Ver diagnóstico' })).toBeNull()
    forbidden()
  })

  it('permite reintentar la conexión sin ocultar los pendientes', async () => {
    native().read.mockReturnValue(inbox())
    native().diagnostics.mockImplementation(fail)
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos comprobar la conexión.')
    expect(screen.getByRole('button', { name: `Revisar pago, ${name}` })).toBeOnTheScreen()
    forbidden()

    native().diagnostics.mockReturnValue(diagnosis())
    await press('Reintentar')

    expect(await screen.findByText('Lectura conectada')).toBeOnTheScreen()
  })

  it.each([
    ['unknown', 'Esperando conexión'],
    ['disconnected', 'Servicio desconectado, esperando conexión'],
  ] as const)('con la conexión %s solo vuelve a consultar', async (connection, status) => {
    native().read.mockReturnValue(inbox())
    native().diagnostics.mockReturnValue(diagnosis(connection))
    await open()

    expect(await screen.findByText(status)).toHaveProp('accessibilityLiveRegion', 'polite')
    expect(screen.getByText('Android se encarga de la conexión.')).toBeOnTheScreen()
    expect(screen.getByText(/En teléfonos Xiaomi/)).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: `Revisar pago, ${name}` })).toBeOnTheScreen()
    forbidden()

    native().diagnostics.mockReturnValue(diagnosis())
    await press('Actualizar estado')

    expect(await screen.findByText('Lectura conectada')).toBeOnTheScreen()
    expect(native().enable).not.toHaveBeenCalled()
    expect(native().settings).not.toHaveBeenCalled()
  })

  it.each([
    ['connected', EMPTY_CONNECTED],
    ['unknown', EMPTY_UNKNOWN],
    ['disconnected', EMPTY_UNKNOWN],
  ] as const)('explica la bandeja vacía con la conexión %s', async (connection, message) => {
    native().read.mockReturnValue(inbox([]))
    native().diagnostics.mockReturnValue(diagnosis(connection))
    await open()

    expect(await screen.findByText(message)).toBeOnTheScreen()
    forbidden()
  })

  it('muestra fuente, fecha y hora, y distingue tarjetas iguales', async () => {
    native().read.mockReturnValue(
      inbox([notice, { ...notice, id: 'b' }, { ...notice, id: 'c', merchant: '' }]),
    )
    await open()

    expect(await screen.findAllByText('Galicia · 10/01/2026 14:32')).toHaveLength(3)
    expect(screen.getAllByText('Café Prueba')).toHaveLength(2)
    for (const label of [name, `${name}, aviso 2`, 'Galicia, $ 1.234,56, 10/01/2026 14:32']) {
      expect(screen.getByRole('button', { name: `Revisar pago, ${label}` })).toBeOnTheScreen()
      expect(screen.getByRole('button', { name: `Descartar, ${label}` })).toBeOnTheScreen()
    }
    expect(screen.getByRole('header', { name: 'Fijos y pagos' })).toBeOnTheScreen()
    expect(screen.getByRole('header', { name: 'Movimientos mensuales' })).toBeOnTheScreen()
    expect(screen.getByRole('header', { name: 'Galicia y Mercado Pago' })).toBeOnTheScreen()
  })

  it.each([
    ['accepted', 'Se creó una propuesta para revisar.'],
    ['repeated', 'Ya se había procesado.'],
    ['group_summary', 'Era un resumen de varios avisos.'],
    ['no_text', 'El aviso no tenía texto.'],
    ['not_confirmed', 'No confirmaba un pago.'],
    ['excluded', 'Parecía otro tipo de aviso, no un pago.'],
    ['no_amount', 'No encontramos un importe en pesos.'],
    ['multiple_amounts', 'Tenía más de un importe.'],
    ['something_new', 'No se pudo interpretar.'],
  ])('despliega el diagnóstico con el resultado %s', async (outcome, text) => {
    native().read.mockReturnValue(inbox([]))
    native().diagnostics.mockReturnValue(
      diagnosis('connected', [
        { source: 'Galicia', lastNoticeAt: when, lastOutcome: outcome as NoticeOutcome },
        { source: 'Mercado Pago', lastNoticeAt: null, lastOutcome: null },
      ]),
    )
    await open()
    expect(await screen.findByRole('button', { name: 'Ver diagnóstico' })).toBeCollapsed()
    expect(screen.queryByText(text)).toBeNull()

    await press('Ver diagnóstico')

    expect(screen.getByRole('button', { name: 'Ocultar diagnóstico' })).toBeExpanded()
    expect(screen.getByText('Último aviso: 10/01/2026 14:32')).toBeOnTheScreen()
    expect(screen.getByText(text)).toBeOnTheScreen()
    expect(screen.getByText('Todavía no llegó ningún aviso.')).toBeOnTheScreen()
    forbidden()

    await press('Ocultar diagnóstico')
    expect(screen.queryByText(text)).toBeNull()
  })

  it('vuelve a leer al regresar a primer plano', async () => {
    native().read.mockReturnValue(inbox([], false))
    await open()
    await screen.findByText('Falta el permiso de Android para leer notificaciones.')

    native().read.mockReturnValue(inbox())
    await foreground()

    expect(screen.getByText('Lectura conectada')).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: `Revisar pago, ${name}` })).toBeOnTheScreen()
  })

  it('no muestra los pagos de un usuario a otro', async () => {
    native().read.mockImplementation((user) =>
      inbox(user === 'user-1' ? [notice] : [{ ...notice, merchant: 'Kiosco Prueba' }]),
    )
    await open()
    await screen.findByText('Café Prueba')
    const other = { ...fakeSession(), user: { ...fakeSession().user, id: 'user-2' } }

    await act(async () => fakeAuth.emit('SIGNED_IN', other))
    const link = screen.queryByRole('button', { name: 'Fijos y pagos' })
    if (link) await userEvent.press(link)

    expect(await screen.findByText('Kiosco Prueba')).toBeOnTheScreen()
    expect(screen.queryByText('Café Prueba')).toBeNull()
    expect(native().read).toHaveBeenLastCalledWith('user-2')
  })

  it.each([
    ['activar', 'enable', 'Activar lectura de pagos', 'No pudimos activar la lectura de pagos.'],
    [
      'abrir ajustes',
      'settings',
      'Activar lectura de pagos',
      'No pudimos abrir los ajustes de Android.',
    ],
  ] as const)('avisa si falla al %s y permite reintentar', async (_, method, button, message) => {
    native().read.mockReturnValue({ enabled: false, granted: false, pending: [] })
    native()[method].mockImplementationOnce(fail)
    await open()

    await press(button)
    expect(screen.getByRole('alert')).toHaveTextContent(message)

    await press(button)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('avisa si no puede descartar, sin ocultar el pendiente', async () => {
    native().read.mockReturnValue(inbox())
    native().dismiss.mockImplementationOnce(fail)
    await open()

    await press(`Descartar, ${name}`)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos descartar el aviso.')
    expect(screen.getByRole('button', { name: `Revisar pago, ${name}` })).toBeOnTheScreen()

    native().dismiss.mockImplementation(() => native().read.mockReturnValue(inbox([])))
    await press(`Descartar, ${name}`)

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(EMPTY_CONNECTED)).toBeOnTheScreen()
  })

  it('olvida el error de una acción al volver a primer plano', async () => {
    native().read.mockReturnValue(inbox())
    native().dismiss.mockImplementationOnce(fail)
    await open()
    await press(`Descartar, ${name}`)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos descartar el aviso.')

    await foreground()

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: `Revisar pago, ${name}` })).toBeOnTheScreen()
  })

  it('avisa si no puede desactivar, sin ocultar el pendiente', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
    native().read.mockReturnValue(inbox())
    native().disable.mockImplementation(fail)
    await open()

    await press('Desactivar y borrar pendientes')
    const buttons = alert.mock.lastCall?.[2] as AlertButton[]
    await act(async () => buttons[1]?.onPress?.())

    expect(screen.getByRole('alert')).toHaveTextContent(
      'No pudimos desactivar la lectura de pagos.',
    )
    expect(screen.getByRole('button', { name: `Revisar pago, ${name}` })).toBeOnTheScreen()
  })
})
