import { screen, userEvent, act } from '@testing-library/react-native'
import { Alert, ToastAndroid, type AlertButton } from 'react-native'
import { monthlyApi } from '@/data/api'
import { fakeData } from '@/test/fake-data'
import { renderApp } from '@/test/render-app'
import { fakeAuth } from '@/test/fake-supabase-auth'
import { setToday } from '@/test/clock'
import { wallet } from './wallet'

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
