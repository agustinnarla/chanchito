import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import './zod-config'

describe('zod config', () => {
  it('turns off compiled validators, which the CSP forbids', () => {
    expect(z.config().jitless).toBe(true)
    expect(z.object({ amount: z.int() }).parse({ amount: 1 })).toEqual({ amount: 1 })
  })
})
