import { act, renderHook } from '@testing-library/react-native'
import { finishSaving, startSaving, useSavingPayments } from './saving-payments'

it('marks only that notice of that user, until it finishes', async () => {
  const mine = await renderHook(() => useSavingPayments('user-1'))
  const other = await renderHook(() => useSavingPayments('user-2'))

  await act(async () => startSaving('user-1', 'a'))

  expect([...mine.result.current]).toEqual(['a'])
  expect(other.result.current.size).toBe(0)

  await act(async () => startSaving('user-1', 'b'))
  await act(async () => finishSaving('user-1', 'a'))

  expect([...mine.result.current]).toEqual(['b'])
})
