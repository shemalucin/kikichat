import { Router } from 'express'
import { admin } from '../lib/supabase.js'

/** Small public surface used by the website: branding/settings and live ad placements. */
export const publicInfoRouter = Router()

const PUBLIC_KEYS = ['platform_name', 'logo_url', 'brand_color', 'support_email', 'maintenance_mode', 'maintenance_message'] as const

publicInfoRouter.get('/settings/public', async (_req, res) => {
  const { data, error } = await admin.from('platform_settings').select('key, value').in('key', [...PUBLIC_KEYS])
  const settings: Record<string, unknown> = {}
  if (!error) for (const row of data ?? []) settings[row.key] = row.value
  res.set('Cache-Control', 'public, max-age=30')
  res.json({
    platform_name: typeof settings.platform_name === 'string' ? settings.platform_name : 'KikiChat',
    logo_url: typeof settings.logo_url === 'string' ? settings.logo_url : '',
    brand_color: typeof settings.brand_color === 'string' ? settings.brand_color : '#FF8000',
    support_email: typeof settings.support_email === 'string' ? settings.support_email : '',
    maintenance_mode: settings.maintenance_mode === true,
    maintenance_message: typeof settings.maintenance_message === 'string' ? settings.maintenance_message : 'KikiChat is temporarily unavailable for scheduled maintenance. Please try again shortly.',
  })
})

/** Approved, in-window ad campaigns for a placement. Empty object when none are booked. */
publicInfoRouter.get('/ads', async (req, res) => {
  const placement = typeof req.query.placement === 'string' ? req.query.placement : ''
  const now = new Date().toISOString()
  let query = admin.from('ad_campaigns').select('id, title, body, advertiser_name, target_url, image_url, placement, starts_at, ends_at').eq('status', 'approved')
  if (['feed', 'stories', 'sidebar', 'explore'].includes(placement)) query = query.eq('placement', placement)
  const { data, error } = await query.order('created_at', { ascending: false }).limit(5)
  if (error) return void res.json({ ads: [] })
  const active = (data ?? []).filter((ad) => {
    const starts = (ad as { starts_at?: string | null }).starts_at
    const ends = (ad as { ends_at?: string | null }).ends_at
    return (!starts || starts <= now) && (!ends || ends >= now)
  })
  res.set('Cache-Control', 'public, max-age=30')
  res.json({ ads: active })
})
