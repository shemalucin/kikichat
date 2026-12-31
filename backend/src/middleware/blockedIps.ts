import type { Request, RequestHandler } from 'express'
import { admin } from '../lib/supabase.js'

/** The visitor's address, matching the rate limiter's logic on Render. */
export const clientIp = (req: Request) =>
  String((process.env.RENDER && req.get('cf-connecting-ip')) || req.ip || 'unknown').replace(/^::ffff:/, '')

let cache: { at: number; ips: Set<string> } = { at: 0, ips: new Set() }
const TTL = 30_000

async function blockedSet() {
  if (Date.now() - cache.at < TTL) return cache.ips
  try {
    const now = new Date().toISOString()
    const { data, error } = await admin.from('blocked_ips').select('ip,expires_at')
    if (!error) cache = { at: Date.now(), ips: new Set((data ?? []).filter((row) => !row.expires_at || row.expires_at > now).map((row) => row.ip)) }
  } catch { /* The security tables may not exist before the admin migration runs. */ }
  return cache.ips
}

export const clearBlockedIpsCache = () => { cache = { at: 0, ips: new Set() } }

/** Real enforcement for the admin Security module: blocked addresses cannot reach any API route. */
export const blockedIpGuard: RequestHandler = async (req, res, next) => {
  const ips = await blockedSet()
  if (ips.has(clientIp(req))) {
    return void res.status(403).json({ error: { code: 'ip_blocked', message: 'Access from this network has been blocked by an administrator.' } })
  }
  next()
}
