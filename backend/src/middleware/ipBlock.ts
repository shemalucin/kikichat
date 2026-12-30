import type { RequestHandler } from 'express'
import { admin } from '../lib/supabase.js'

type IpRule = { ip_address: string; expires_at: string | null }
let cachedRules: IpRule[] = []
let refreshedAt = 0
const normalise = (ip: string) => ip.startsWith('::ffff:') ? ip.slice(7) : ip

export const ipBlockMiddleware: RequestHandler = async (req, res, next) => {
  if (req.method === 'OPTIONS' || req.path.startsWith('/admin') || req.path === '/auth/login' || req.path === '/auth/refresh') return next()
  try {
    if (Date.now() - refreshedAt > 15000) {
      const response = await admin.from('admin_ip_rules').select('ip_address,expires_at').limit(2000)
      if (!response.error) {
        cachedRules = (response.data ?? []) as IpRule[]
        refreshedAt = Date.now()
      }
    }
    const ip = normalise(req.ip || '')
    const blocked = cachedRules.some(rule =>
      normalise(rule.ip_address) === ip && (!rule.expires_at || Date.parse(rule.expires_at) > Date.now()))
    if (blocked) return res.status(403).json({ error: { code: 'ip_blocked', message: 'Access from this network address is restricted.' } })
  } catch (error) {
    console.warn('IP block rule lookup failed:', error instanceof Error ? error.message : 'unknown error')
  }
  next()
}
