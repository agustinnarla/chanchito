import type { FakeDataSeed } from '@chanchito/data/testing'
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { act, screen, userEvent, waitFor } from '@testing-library/react-native'
import { Alert, ToastAndroid, type AlertButton } from 'react-native'
import { router } from 'expo-router'
import { monthlyApi } from '@/data/api'
import { wallet } from '@/features/planner/wallet'
import { fakeData } from '@/test/fake-data'
import { setToday } from '@/test/clock'
import { fakeAuth, fakeSession } from '@/test/fake-supabase-auth'
import { renderApp } from '@/test/render-app'

const seed: FakeDataSeed = {
  categories: [
    { name: 'Supermercado', kind: 'expense', emoji: 'shopping_cart' },
    { name: 'Farmacia', kind: 'expense', emoji: 'pill' },
    { name: 'Gimnasio', kind: 'expense', archived: true },
    { name: 'Sueldo', kind: 'income', emoji: 'briefcase' },
  ],
  accounts: [
    { name: 'Dólares', currency: 'USD' },
    { name: 'Vieja', archived: true },
  ],
  movements: [
    { category: 'Supermercado', amount: 50000, occurredOn: '2026-10-07', description: 'Coto' },
  ],
}

let toast: jest.SpyInstance
let alert: jest.SpyInstance

beforeEach(() => {
  setToday(new Date(2026, 9, 15, 12, 0))
  fakeData.reset(seed)
  toast = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => undefined)
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

/** Presses a button of the last Alert.alert, like tapping it in the dialog. */
async function answerAlert(text: string) {
  const buttons = alert.mock.lastCall?.[2] as AlertButton[] | undefined
  const button = buttons?.find((b) => b.text === text)
  if (!button) throw new Error(`No "${text}" in the alert`)
  await act(async () => button.onPress?.())
}

async function openNewMovement() {
  await renderApp()
  await userEvent.press(await screen.findByRole('button', { name: 'Nuevo movimiento' }))
  await screen.findByRole('header', { name: 'Nuevo movimiento' })
}

async function openMovement(name: RegExp) {
  await renderApp()
  await userEvent.press(await screen.findByRole('button', { name }))
  await screen.findByRole('header', { name: 'Editar movimiento' })
}

describe('new movement', () => {
  it("starts as an expense in the last movement's account, dated today", async () => {
    await openNewMovement()

    expect(screen.getByRole('radio', { name: 'Gasto' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Cuenta en pesos, en pesos' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Fecha: 15/10/2026' })).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Eliminar' })).not.toBeOnTheScreen()
  })

  it('saves an expense and shows it on the home screen', async () => {
    await openNewMovement()

    await userEvent.type(screen.getByLabelText('Monto'), '1.234,56')
    await userEvent.press(screen.getByRole('radio', { name: 'Supermercado' }))
    await userEvent.type(screen.getByLabelText('Descripción (opcional)'), '  Compra   del mes ')
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('-$ 1.234,56')).toBeOnTheScreen()
    expect(screen.getByText('Compra del mes')).toBeOnTheScreen()
    expect(toast).toHaveBeenCalledWith('Movimiento guardado', ToastAndroid.SHORT)
    expect(fakeData.movements().at(-1)).toMatchObject({
      amount: { amount: 123456, currency: 'ARS' },
      occurredOn: '2026-10-15',
      description: 'Compra del mes',
    })
  })

  it('offers the active accounts, alphabetically, instead of a currency choice', async () => {
    await openNewMovement()

    expect(
      screen
        .getAllByRole('radio')
        .map((radio) => radio.props.accessibilityLabel as string)
        .filter((name) => name.includes(', en ')),
    ).toEqual(['Cuenta en pesos, en pesos', 'Dólares, en dólares'])
    expect(screen.queryByRole('radiogroup', { name: 'Moneda' })).not.toBeOnTheScreen()
  })

  it('says to create an account on the web when there are no active ones', async () => {
    fakeData.reset({ ...seed, movements: [], accounts: [{ name: 'Vieja', archived: true }] })
    await openNewMovement()

    expect(
      await screen.findByText(
        'Creá una cuenta desde la web: cada movimiento sale de una o entra a una.',
      ),
    ).toBeOnTheScreen()
    expect(screen.queryByLabelText('Monto')).not.toBeOnTheScreen()
  })

  it('saves income in a dollar account, in dollars', async () => {
    await openNewMovement()

    await userEvent.press(screen.getByRole('radio', { name: 'Ingreso' }))
    await userEvent.type(screen.getByLabelText('Monto'), '100')
    await userEvent.press(screen.getByRole('radio', { name: 'Dólares, en dólares' }))
    await userEvent.press(screen.getByRole('radio', { name: 'Sueldo' }))
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('+US$ 100,00')).toBeOnTheScreen()
    expect(fakeData.movements().at(-1)).toMatchObject({
      amount: { amount: 10000, currency: 'USD' },
      account: { name: 'Dólares' },
    })
  })

  it.each([
    ['', 'Ingresá un monto.'],
    ['0', 'El monto tiene que ser mayor a 0.'],
    ['-5', 'El monto no puede ser negativo.'],
    ['1,234', 'El monto puede tener hasta 2 decimales.'],
  ])('rejects the amount %j', async (amount, message) => {
    await openNewMovement()

    if (amount) await userEvent.type(screen.getByLabelText('Monto'), amount)
    await userEvent.press(screen.getByRole('radio', { name: 'Supermercado' }))
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText(message)).toBeOnTheScreen()
    expect(fakeData.movements()).toHaveLength(1)
  })

  it('asks for a category', async () => {
    await openNewMovement()

    await userEvent.type(screen.getByLabelText('Monto'), '100')
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText('Elegí una categoría.')).toBeOnTheScreen()
    expect(fakeData.movements()).toHaveLength(1)
  })

  it('rejects a description longer than 100 characters', async () => {
    await openNewMovement()

    await userEvent.type(screen.getByLabelText('Monto'), '100')
    await userEvent.press(screen.getByRole('radio', { name: 'Supermercado' }))
    await userEvent.type(screen.getByLabelText('Descripción (opcional)'), 'a'.repeat(101))
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText('La descripción puede tener hasta 100 caracteres.')).toBeOnTheScreen()
  })

  it("offers only the chosen kind's active categories", async () => {
    await openNewMovement()
    const OTHER_CHOICES = ['Gasto', 'Ingreso']
    const categories = () =>
      screen
        .getAllByRole('radio')
        .map((radio) => radio.props.accessibilityLabel as string)
        // Leave out the kind and the accounts ("Dólares, en dólares")
        .filter((name) => !OTHER_CHOICES.includes(name) && !name.includes(', en '))

    expect(categories()).toEqual(['Farmacia', 'Supermercado'])

    await userEvent.press(screen.getByRole('radio', { name: 'Supermercado' }))
    await userEvent.press(screen.getByRole('radio', { name: 'Ingreso' }))

    expect(categories()).toEqual(['Sueldo'])
    expect(screen.getByRole('radio', { name: 'Sueldo' })).not.toBeChecked()
  })

  it('says when there are no categories of the kind', async () => {
    fakeData.reset({
      categories: [{ name: 'Supermercado', kind: 'expense' }],
      accounts: [{ name: 'Efectivo' }],
    })
    await openNewMovement()

    await userEvent.press(screen.getByRole('radio', { name: 'Ingreso' }))

    expect(
      screen.getByText('No tenés categorías de ingreso. Crealas desde la web, en Categorías.'),
    ).toBeOnTheScreen()
  })

  it('takes the date from the calendar', async () => {
    jest
      .spyOn(DateTimePickerAndroid, 'open')
      .mockImplementation(({ onChange }) =>
        onChange?.(
          { type: 'set', nativeEvent: { timestamp: 0, utcOffset: 0 } },
          new Date(2026, 8, 30, 23, 30),
        ),
      )
    await openNewMovement()

    await userEvent.press(screen.getByRole('button', { name: 'Fecha: 15/10/2026' }))
    expect(screen.getByRole('button', { name: 'Fecha: 30/09/2026' })).toBeOnTheScreen()

    await userEvent.type(screen.getByLabelText('Monto'), '10')
    await userEvent.press(screen.getByRole('radio', { name: 'Farmacia' }))
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(fakeData.movements().at(-1)?.occurredOn).toBe('2026-09-30'))
  })

  it('keeps the date when the calendar is dismissed', async () => {
    jest
      .spyOn(DateTimePickerAndroid, 'open')
      .mockImplementation(({ onChange }) =>
        onChange?.({ type: 'dismissed', nativeEvent: { timestamp: 0, utcOffset: 0 } }, undefined),
      )
    await openNewMovement()

    await userEvent.press(screen.getByRole('button', { name: 'Fecha: 15/10/2026' }))

    expect(screen.getByRole('button', { name: 'Fecha: 15/10/2026' })).toBeOnTheScreen()
  })

  it('shows the error without losing what was typed when it cannot save', async () => {
    await openNewMovement()
    await userEvent.type(screen.getByLabelText('Monto'), '100')
    await userEvent.press(screen.getByRole('radio', { name: 'Supermercado' }))
    fakeData.setOffline(true)

    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo guardar el movimiento. Revisá tu conexión y probá de nuevo.',
    )
    expect(screen.getByLabelText('Monto')).toHaveDisplayValue('100')
  })

  it('leaves right away when nothing was typed', async () => {
    await openNewMovement()

    await userEvent.press(screen.getByRole('button', { name: 'Cerrar' }))

    expect(await screen.findByRole('header', { name: 'Octubre 2026' })).toBeOnTheScreen()
    expect(alert).not.toHaveBeenCalled()
  })

  it('asks before discarding what was typed', async () => {
    await openNewMovement()
    await userEvent.type(screen.getByLabelText('Monto'), '100')

    await userEvent.press(screen.getByRole('button', { name: 'Cerrar' }))
    expect(alert).toHaveBeenCalledWith(
      '¿Descartar los cambios?',
      'Lo que escribiste no se va a guardar.',
      expect.any(Array),
    )
    await answerAlert('Seguir editando')
    expect(screen.getByLabelText('Monto')).toHaveDisplayValue('100')

    await userEvent.press(screen.getByRole('button', { name: 'Cerrar' }))
    await answerAlert('Descartar')

    expect(await screen.findByRole('header', { name: 'Octubre 2026' })).toBeOnTheScreen()
    expect(fakeData.movements()).toHaveLength(1)
  })
})

describe('editing', () => {
  it('opens the movement with its data and saves the changes', async () => {
    await openMovement(/Coto/)

    expect(screen.getByLabelText('Monto')).toHaveDisplayValue('500')
    expect(screen.getByRole('radio', { name: 'Supermercado' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Fecha: 07/10/2026' })).toBeOnTheScreen()

    await userEvent.clear(screen.getByLabelText('Monto'))
    await userEvent.type(screen.getByLabelText('Monto'), '750')
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))

    expect(
      await screen.findByRole('button', { name: 'Supermercado, Coto, -$ 750,00' }),
    ).toBeOnTheScreen()
    expect(fakeData.movements()).toHaveLength(1)
  })

  it('keeps an archived category', async () => {
    fakeData.reset({
      categories: [{ name: 'Gimnasio', kind: 'expense', archived: true }],
      movements: [{ category: 'Gimnasio', occurredOn: '2026-10-03', description: 'Cuota' }],
    })
    await openMovement(/Cuota/)

    expect(screen.getByRole('radio', { name: 'Gimnasio (archivada)' })).toBeChecked()
  })

  it('deletes the movement after confirming', async () => {
    await openMovement(/Coto/)

    await userEvent.press(screen.getByRole('button', { name: 'Eliminar' }))
    expect(alert).toHaveBeenCalledWith(
      '¿Eliminar este movimiento?',
      'No se puede deshacer.',
      expect.any(Array),
    )
    await answerAlert('Eliminar')

    expect(await screen.findByText('No hay movimientos en octubre 2026.')).toBeOnTheScreen()
    expect(toast).toHaveBeenCalledWith('Movimiento eliminado', ToastAndroid.SHORT)
  })

  it('keeps the movement when deleting is canceled', async () => {
    await openMovement(/Coto/)

    await userEvent.press(screen.getByRole('button', { name: 'Eliminar' }))
    await answerAlert('Cancelar')

    expect(fakeData.movements()).toHaveLength(1)
    expect(screen.getByRole('header', { name: 'Editar movimiento' })).toBeOnTheScreen()
  })

  it('says when the movement no longer exists', async () => {
    await openMovement(/Coto/)
    await userEvent.press(screen.getByRole('button', { name: 'Cerrar' }))
    for (const movement of fakeData.movements()) {
      await fakeData.movementsApi.deleteMovement(movement.id)
    }

    // The list still shows it until it refreshes
    await userEvent.press(await screen.findByRole('button', { name: /Coto/ }))

    expect(
      await screen.findByText('No encontramos ese movimiento. Puede que se haya eliminado.'),
    ).toBeOnTheScreen()
  })
})

describe('reviewing a detected payment', () => {
  const payment = {
    id: 'notice',
    source: 'Galicia',
    timestamp: new Date(2026, 9, 14, 17).getTime(),
    cents: 12345,
  }
  const inbox = { enabled: true, granted: true, pending: [payment] }
  function native() {
    if (!wallet) throw new Error('Missing wallet mock')
    return wallet
  }
  const read = () => jest.mocked(native().read)
  const dismiss = () => jest.mocked(native().dismiss)

  beforeEach(() => read().mockReturnValue(inbox))
  afterEach(() => {
    read().mockReset().mockReturnValue({ enabled: false, granted: false, pending: [] })
    dismiss().mockReset()
  })

  async function openPayments() {
    await renderApp()
    await userEvent.press(await screen.findByRole('button', { name: 'Fijos y pagos' }))
    return screen.findByRole('button', { name: /^Revisar pago/ })
  }

  async function openPayment() {
    await userEvent.press(await openPayments())
    await screen.findByRole('header', { name: 'Revisar pago' })
  }

  async function save() {
    await userEvent.press(screen.getByRole('radio', { name: 'Supermercado' }))
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))
  }

  const seedPesos = () => fakeData.reset({ ...seed, accounts: [{ name: 'Banco' }], movements: [] })

  it('closes and warns, saving only once, when the notice cannot be removed', async () => {
    seedPesos()
    dismiss().mockImplementation(() => {
      throw new Error('native')
    })
    await openPayment()

    await save()

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        'Movimiento guardado. No pudimos quitar el aviso: descartalo desde Fijos y pagos.',
        ToastAndroid.LONG,
      ),
    )
    expect(screen.queryByRole('header', { name: 'Revisar pago' })).not.toBeOnTheScreen()
    expect(fakeData.movements()).toHaveLength(1)
  })

  it('keeps the notice and the form when saving fails', async () => {
    seedPesos()
    await openPayment()
    fakeData.setOffline(true)

    await save()

    expect(await screen.findByRole('alert')).toBeOnTheScreen()
    expect(screen.getByLabelText('Monto')).toHaveDisplayValue('123,45')
    expect(dismiss()).not.toHaveBeenCalled()
  })

  it('offers to retry when the notice cannot be read', async () => {
    seedPesos()
    const button = await openPayments()
    read().mockImplementation(() => {
      throw new Error('native')
    })
    await userEvent.press(button)

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos abrir el pago.', {
      exact: false,
    })
    read().mockReturnValue(inbox)
    await userEvent.press(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByLabelText('Monto')).toHaveDisplayValue('123,45')
  })

  it("never leaves one user's payment open for another", async () => {
    seedPesos()
    read().mockImplementation((user) => (user === 'user-1' ? inbox : { ...inbox, pending: [] }))
    await openPayment()
    expect(screen.getByLabelText('Monto')).toHaveDisplayValue('123,45')
    const other = { ...fakeSession(), user: { ...fakeSession().user, id: 'user-2' } }

    await act(async () => fakeAuth.emit('SIGNED_IN', other))

    expect(screen.queryByDisplayValue('123,45')).not.toBeOnTheScreen()
  })

  it('keeps what was typed when the same session is refreshed', async () => {
    seedPesos()
    await openPayment()
    await userEvent.type(screen.getByLabelText('Descripción (opcional)'), ' centro')

    await act(async () => fakeAuth.emit('TOKEN_REFRESHED', fakeSession()))

    expect(screen.getByLabelText('Descripción (opcional)')).toHaveDisplayValue('Galicia centro')
  })

  it('keeps an open form, with what was typed, if reading starts failing', async () => {
    seedPesos()
    await openPayment()
    read().mockImplementation(() => {
      throw new Error('native')
    })

    await userEvent.type(screen.getByLabelText('Descripción (opcional)'), ' centro')

    expect(screen.getByLabelText('Descripción (opcional)')).toHaveDisplayValue('Galicia centro')
  })
})

/**
 * Two taps before React renders again, which userEvent can't do: it renders between them. Calls the
 * host view's handler, the one a screen reader's activation uses.
 */
async function pressTwice(name: string) {
  const button = screen.getByRole('button', { name })
  const event = { nativeEvent: {} }
  await act(async () => {
    button.props.onClick(event)
    button.props.onClick(event)
  })
}

/** A request that stays in flight until the test settles it. */
function deferred() {
  let resolve = () => {}
  let reject = () => {}
  const promise = new Promise<never>((ok, fail) => {
    resolve = () => ok(undefined as never)
    reject = () => fail(new Error('network'))
  })
  return {
    promise,
    resolve: () => act(async () => resolve()),
    reject: () => act(async () => reject()),
  }
}

async function fillNewMovement() {
  await userEvent.type(screen.getByLabelText('Monto'), '100')
  await userEvent.press(screen.getByRole('radio', { name: 'Supermercado' }))
}

async function openMonthly() {
  await renderApp()
  await userEvent.press(await screen.findByRole('button', { name: 'Fijos y pagos' }))
  await userEvent.press(await screen.findByRole('button', { name: 'Programar un fijo' }))
  await screen.findByRole('header', { name: 'Nuevo fijo' })
  await fillNewMovement()
}

describe('saving only once', () => {
  it('creates one movement from two taps', async () => {
    await openNewMovement()
    await fillNewMovement()

    await pressTwice('Guardar')

    expect(fakeData.movements()).toHaveLength(2)
  })

  it('schedules once from two taps', async () => {
    jest.mocked(monthlyApi.schedule).mockClear()
    await openMonthly()

    await pressTwice('Programar')

    expect(monthlyApi.schedule).toHaveBeenCalledTimes(1)
  })

  it('updates once from two taps', async () => {
    const update = jest.spyOn(fakeData.movementsApi, 'updateMovement')
    await openMovement(/Coto/)

    await pressTwice('Guardar')

    expect(update).toHaveBeenCalledTimes(1)
  })

  it('can retry after a failure, and creates only one', async () => {
    await openNewMovement()
    await fillNewMovement()
    fakeData.setOffline(true)
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByRole('alert')
    fakeData.setOffline(false)

    await pressTwice('Guardar')

    expect(fakeData.movements()).toHaveLength(2)
  })
})

describe('leaving while saving', () => {
  const SAVING = 'Todavía se está guardando'
  const payment = {
    id: 'notice',
    source: 'Galicia',
    timestamp: new Date(2026, 9, 14, 17).getTime(),
    cents: 12345,
  }
  function native() {
    if (!wallet) throw new Error('Missing wallet mock')
    return wallet
  }
  const dismiss = () => jest.mocked(native().dismiss)

  beforeEach(() => {
    fakeData.reset({ ...seed, accounts: [{ name: 'Banco' }], movements: [] })
    jest.mocked(native().read).mockReturnValue({ enabled: true, granted: true, pending: [payment] })
  })
  afterEach(() => {
    jest
      .mocked(native().read)
      .mockReset()
      .mockReturnValue({ enabled: false, granted: false, pending: [] })
    dismiss().mockReset()
  })

  /** Reviews the payment and saves it, with the request still in flight. */
  async function savePayment() {
    const request = deferred()
    jest
      .spyOn(fakeData.movementsApi, 'createMovement')
      .mockImplementationOnce(() => request.promise)
    await renderApp()
    await userEvent.press(await screen.findByRole('button', { name: 'Fijos y pagos' }))
    await userEvent.press(await screen.findByRole('button', { name: /^Revisar pago/ }))
    await screen.findByRole('header', { name: 'Revisar pago' })
    await userEvent.press(screen.getByRole('radio', { name: 'Supermercado' }))
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByRole('button', { name: 'Guardando…' })
    return request
  }

  const close = () => userEvent.press(screen.getByRole('button', { name: 'Cerrar' }))
  const onPlanner = () => screen.queryByRole('header', { name: 'Fijos y pagos' })

  it('warns even without typed changes, and waiting keeps the form', async () => {
    const request = deferred()
    jest
      .spyOn(fakeData.movementsApi, 'updateMovement')
      .mockImplementationOnce(() => request.promise)
    fakeData.reset(seed)
    await openMovement(/Coto/)
    await userEvent.press(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByRole('button', { name: 'Guardando…' })

    await close()

    expect(alert).toHaveBeenLastCalledWith(
      SAVING,
      'Si salís ahora, el movimiento puede guardarse igual.',
      expect.any(Array),
    )
    await answerAlert('Esperar')
    expect(screen.getByLabelText('Monto')).toHaveDisplayValue('500')
  })

  it('still handles the notice after leaving, without navigating again', async () => {
    const request = await savePayment()
    await act(async () => router.back())
    expect(alert.mock.lastCall?.[0]).toBe(SAVING)

    await answerAlert('Salir igual')
    expect(onPlanner()).toBeOnTheScreen()
    await request.resolve()

    expect(dismiss().mock.calls).toEqual([['user-1', 'notice']])
    expect(toast).toHaveBeenCalledWith('Movimiento guardado', ToastAndroid.SHORT)
    expect(onPlanner()).toBeOnTheScreen()
  })

  it('says if removing the notice fails after leaving', async () => {
    dismiss().mockImplementation(() => {
      throw new Error('native')
    })
    const request = await savePayment()
    await close()
    await answerAlert('Salir igual')

    await request.resolve()

    expect(toast).toHaveBeenCalledWith(
      'Movimiento guardado. No pudimos quitar el aviso: descartalo desde Fijos y pagos.',
      ToastAndroid.LONG,
    )
  })

  it('says if saving fails after leaving, and keeps the notice', async () => {
    const request = await savePayment()
    await close()
    await answerAlert('Salir igual')

    await request.reject()

    expect(toast).toHaveBeenCalledWith('No se pudo guardar el movimiento.', ToastAndroid.LONG)
    expect(dismiss()).not.toHaveBeenCalled()
    expect(onPlanner()).toBeOnTheScreen()
  })

  it('says it failed when leaving from a dialog that was open as it failed', async () => {
    const request = await savePayment()
    await close()
    await request.reject()
    expect(toast).not.toHaveBeenCalled()

    await answerAlert('Salir igual')

    expect(toast.mock.calls).toEqual([['No se pudo guardar el movimiento.', ToastAndroid.LONG]])
    expect(onPlanner()).toBeOnTheScreen()
    expect(dismiss()).not.toHaveBeenCalled()
    expect(reviewButton()).toBeEnabled()
  })

  it('does not navigate again from the dialog once saved', async () => {
    const request = await savePayment()
    await close()

    await request.resolve()
    expect(onPlanner()).toBeOnTheScreen()
    await answerAlert('Salir igual')

    expect(onPlanner()).toBeOnTheScreen()
  })

  const reviewButton = () => screen.getByRole('button', { name: /^Revisar pago/ })
  const openNotice = () => act(async () => router.push('/movimiento?pago=notice'))

  /** After leaving, the inbox no longer has the notice once it is dismissed. */
  function removeOnDismiss() {
    dismiss().mockImplementation(() => {
      jest.mocked(native().read).mockReturnValue({ enabled: true, granted: true, pending: [] })
    })
  }

  async function leaveWhileSaving() {
    const request = await savePayment()
    await close()
    await answerAlert('Salir igual')
    return request
  }

  it('keeps the card disabled until saved, then removes it', async () => {
    removeOnDismiss()
    const request = await leaveWhileSaving()
    expect(screen.getByText('Guardando…')).toBeOnTheScreen()
    expect(reviewButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Descartar/ })).toBeDisabled()

    await request.resolve()

    expect(screen.queryByRole('button', { name: /^Revisar pago/ })).not.toBeOnTheScreen()
    expect(screen.queryByText('Guardando…')).not.toBeOnTheScreen()
    expect(fakeData.movementsApi.createMovement).toHaveBeenCalledTimes(1)
  })

  it('lets the notice be saved again, once, after failing', async () => {
    const request = await leaveWhileSaving()

    await request.reject()
    expect(reviewButton()).toBeEnabled()
    await userEvent.press(reviewButton())
    await screen.findByRole('header', { name: 'Revisar pago' })
    await userEvent.press(screen.getByRole('radio', { name: 'Supermercado' }))
    await pressTwice('Guardar')

    expect(fakeData.movements()).toHaveLength(1)
    expect(dismiss()).toHaveBeenCalledTimes(1)
  })

  it('shows no form for a notice being saved, then says it is no longer pending', async () => {
    removeOnDismiss()
    const request = await leaveWhileSaving()
    await openNotice()
    expect(screen.getByText('Este pago se está guardando.')).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeOnTheScreen()

    await request.resolve()

    expect(screen.getByText('Este pago ya no está pendiente.')).toBeOnTheScreen()
  })

  it('lets that second screen review the notice if saving fails', async () => {
    const request = await leaveWhileSaving()
    await openNotice()

    await request.reject()

    expect(screen.getByLabelText('Monto')).toHaveDisplayValue('123,45')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled()
  })

  it('releases the notice if it cannot be removed after saving', async () => {
    dismiss().mockImplementation(() => {
      throw new Error('native')
    })
    const request = await leaveWhileSaving()

    await request.resolve()

    expect(reviewButton()).toBeEnabled()
  })

  it('calls a scheduled movement "el fijo"', async () => {
    const request = deferred()
    jest.mocked(monthlyApi.schedule).mockImplementationOnce(() => request.promise)
    await openMonthly()
    await userEvent.press(screen.getByRole('button', { name: 'Programar' }))
    await screen.findByRole('button', { name: 'Guardando…' })

    await close()
    expect(alert).toHaveBeenLastCalledWith(
      SAVING,
      'Si salís ahora, el fijo puede guardarse igual.',
      expect.any(Array),
    )
    await answerAlert('Salir igual')
    await request.reject()

    expect(toast).toHaveBeenCalledWith('No se pudo guardar el fijo.', ToastAndroid.LONG)
  })
})
