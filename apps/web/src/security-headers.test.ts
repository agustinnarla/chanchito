// @vitest-environment node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BINANCE_URL } from './features/investments/btc-price'
import { MEP_URL } from './features/savings/exchange-rate'

// The headers Vercel sends (spec 022)
const read = (file: string) => readFileSync(path.join(import.meta.dirname, '..', file), 'utf8')

type HeaderRule = { source: string; headers: { key: string; value: string }[] }
const rules = (JSON.parse(read('vercel.json')) as { headers: HeaderRule[] }).headers

const headersFor = (source: string) =>
  Object.fromEntries(
    rules.filter((r) => r.source === source).flatMap((r) => r.headers.map((h) => [h.key, h.value])),
  )

const site = headersFor('/(.*)')
const policy = new Map(
  (site['Content-Security-Policy'] ?? '').split(';').map((directive) => {
    const [name = '', ...sources] = directive.trim().split(/\s+/)
    return [name, sources]
  }),
)

const inlineScripts = [
  ...read('index.html').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g),
].map((match) => match[1] ?? '')

describe('security headers', () => {
  it('allows exactly the inline scripts of index.html, by their hash', () => {
    const expected = inlineScripts.map(
      (script) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`,
    )
    const allowed = policy.get('script-src')?.filter((source) => source.startsWith("'sha"))

    expect(inlineScripts).not.toHaveLength(0)
    expect(allowed?.sort()).toEqual(expected.sort())
  })

  it('has no eval, wildcards or inline scripts', () => {
    const sources = [...policy.values()].flat()

    expect(sources).not.toContain("'unsafe-eval'")
    expect(sources.filter((source) => source.includes('*'))).toEqual([])
    // Only styles may be inline: sonner and the dialogs' scroll lock inject <style> (spec 022)
    const withInline = [...policy].filter(([, allowed]) => allowed.includes("'unsafe-inline'"))
    expect(withInline.map(([name]) => name)).toEqual(['style-src'])
  })

  it('keeps everything else closed', () => {
    expect(policy.get('default-src')).toEqual(["'self'"])
    expect(policy.get('object-src')).toEqual(["'none'"])
    expect(policy.get('frame-ancestors')).toEqual(["'none'"])
    expect(policy.get('base-uri')).toEqual(["'self'"])
    expect(policy.get('form-action')).toEqual(["'self'"])
  })

  it('lets the app reach the price services', () => {
    expect(policy.get('connect-src')).toEqual(
      expect.arrayContaining([new URL(BINANCE_URL).origin, new URL(MEP_URL).origin]),
    )
  })

  it('turns off browser features the app does not use', () => {
    expect(site['Permissions-Policy']).toContain('camera=()')
    expect(site['Permissions-Policy']).toContain('geolocation=()')
  })

  it('keeps the earlier headers', () => {
    expect(site).toMatchObject({
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    })
    expect(headersFor('/sw.js')).toEqual({ 'Cache-Control': 'no-cache' })
  })
})
