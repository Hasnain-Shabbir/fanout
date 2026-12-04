import { describe, expect, it } from 'vitest'
import { checkForUpdate } from './check'

const reply = (body: unknown, init: ResponseInit = { status: 200 }) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), init)

describe('checkForUpdate', () => {
  it('reports a newer release', async () => {
    expect(await checkForUpdate('0.1.0', reply({ tag_name: 'v0.2.0', name: 'ignored' }))).toEqual({ status: 'available', latest: '0.2.0' })
  })
  it('reports up to date for the same or an older tag', async () => {
    expect(await checkForUpdate('0.2.0', reply({ tag_name: 'v0.2.0' }))).toEqual({ status: 'current', latest: '0.2.0' })
    expect(await checkForUpdate('0.3.0', reply({ tag_name: '0.2.0' }))).toEqual({ status: 'current', latest: '0.2.0' })
  })
  it('sends one GET with no identifiers, no auth and no redirects', async () => {
    let seen: { url: string; init: RequestInit } | undefined
    await checkForUpdate('0.1.0', async (url, init) => ((seen = { url, init }), new Response('{"tag_name":"v0.1.0"}')))
    expect(seen?.url).toBe('https://api.github.com/repos/Hasnain-Shabbir/fanout/releases/latest')
    expect(seen?.init.redirect).toBe('error')
    expect(seen?.init.method ?? 'GET').toBe('GET')
    expect(Object.keys(seen?.init.headers ?? {}).sort()).toEqual(['Accept', 'User-Agent'])
    expect(seen?.init.credentials).toBeUndefined()
    expect(seen?.init.body).toBeUndefined()
  })
  it('turns every failure into an error result, never a throw', async () => {
    expect((await checkForUpdate('0.1.0', reply('', { status: 404 }))).status).toBe('error')
    expect((await checkForUpdate('0.1.0', reply('not json'))).status).toBe('error')
    expect((await checkForUpdate('0.1.0', reply({ tag_name: 'v1.0.0-beta' }))).status).toBe('error')
    expect((await checkForUpdate('0.1.0', reply({ tag_name: 5 }))).status).toBe('error')
    expect((await checkForUpdate('0.1.0', async () => { throw new Error('offline') }))).toEqual({ status: 'error', error: 'offline' })
  })
  it('refuses an oversized answer', async () => {
    const big = JSON.stringify({ tag_name: 'v9.0.0', pad: 'x'.repeat(1024 * 1024 + 10) })
    expect((await checkForUpdate('0.1.0', reply(big))).status).toBe('error')
  })
})
