import { describe, expect, it } from 'vitest'
import { fetchAll, PAGE_SIZE } from './paginate'

const rows = (n: number) => Array.from({ length: n }, (_, i) => i)

describe('fetchAll', () => {
  it('asks page after page until one comes back short', async () => {
    const all = rows(PAGE_SIZE * 2 + 3)
    const asked: [number, number][] = []

    const result = await fetchAll(async (from, to) => {
      asked.push([from, to])
      return { data: all.slice(from, to + 1), error: null }
    })

    expect(result).toEqual(all)
    expect(asked).toEqual([
      [0, PAGE_SIZE - 1],
      [PAGE_SIZE, PAGE_SIZE * 2 - 1],
      [PAGE_SIZE * 2, PAGE_SIZE * 3 - 1],
    ])
  })

  it('asks once more when the last page is exactly full', async () => {
    let calls = 0
    const result = await fetchAll(async (from) => {
      calls += 1
      return { data: from === 0 ? rows(PAGE_SIZE) : [], error: null }
    })

    expect(result).toHaveLength(PAGE_SIZE)
    expect(calls).toBe(2)
  })

  it('treats missing data as an empty page', async () => {
    expect(await fetchAll(async () => ({ data: null, error: null }))).toEqual([])
  })

  it('throws the error of a failed page', async () => {
    const error = new Error('offline')
    await expect(fetchAll(async () => ({ data: null, error }))).rejects.toBe(error)
  })
})
