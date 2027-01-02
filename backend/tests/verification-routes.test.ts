import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'

// Callers are identified by their bearer token; roles and RPC calls are faked.
const roles: Record<string, string> = { boss: 'super_admin', mod: 'moderator', support: 'support_agent' }
const TARGET = '11111111-1111-4111-8111-111111111111'
const MISSING = '22222222-2222-4222-8222-222222222222'
const calls: unknown[] = []

mock.module('../src/lib/supabase.js', () => ({
  admin: {
    auth: {
      getUser: async (token: string) => ({ data: { user: { id: token } }, error: null }),
      admin: { getUserById: async (id: string) => id === TARGET ? { data: { user: { id } }, error: null } : { data: { user: null }, error: {} } },
    },
    from: () => ({ select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: async () => ({ data: roles[id] ? { role: roles[id] } : null, error: null }) }) }) }),
    rpc: async (name: string, args: unknown) => { calls.push({ name, args }); return { error: null } },
  },
}))

const express = (await import('express')).default
const { adminRouter } = await import('../src/routes/admin.js')
const { errorHandler } = await import('../src/middleware/error.js')

let server: Server
let base = ''
beforeAll(() => {
  const app = express().use(express.json()).use('/admin', adminRouter).use(errorHandler)
  server = app.listen(0)
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin/users`
})
afterAll(() => { server.close() })

const send = (method: string, as: string | null, body?: unknown, id = TARGET) => fetch(`${base}/${id}/verification`, {
  method,
  headers: { 'Content-Type': 'application/json', ...(as ? { Authorization: `Bearer ${as}` } : {}) },
  body: body ? JSON.stringify(body) : undefined,
})

describe('verification badge endpoints', () => {
  test('reject anonymous, ordinary and under-privileged callers', async () => {
    for (const method of ['PUT', 'DELETE']) {
      expect((await send(method, null, { tier: 'blue' })).status).toBe(401)
      expect((await send(method, TARGET, { tier: 'blue' })).status).toBe(403)
      expect((await send(method, 'support', { tier: 'blue' })).status).toBe(403)
    }
    expect(calls).toHaveLength(0)
  })

  test('reject unknown tiers and unknown accounts', async () => {
    expect((await send('PUT', 'boss', { tier: 'premium' })).status).toBe(400)
    expect((await send('PUT', 'boss', {})).status).toBe(400)
    expect((await send('PUT', 'boss', { tier: 'blue' }, MISSING)).status).toBe(404)
    expect(calls).toHaveLength(0)
  })

  test('assign, change and revoke', async () => {
    for (const [method, as, tier] of [['PUT', 'boss', 'blue'], ['PUT', 'mod', 'white'], ['DELETE', 'mod', null]] as const) {
      const response = await send(method, as, tier ? { tier } : undefined)
      expect(await response.json()).toEqual({ userId: TARGET, verification: tier })
      expect(calls.at(-1)).toEqual({ name: 'set_verification_badge', args: { p_user: TARGET, p_tier: tier, p_admin: as } })
    }
  })
})
