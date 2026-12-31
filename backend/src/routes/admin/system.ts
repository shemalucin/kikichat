import os from 'node:os'
import { Router } from 'express'
import { ApiError } from '../../lib/errors.js'
import { recentErrors } from '../../lib/runtime-log.js'
import { admin } from '../../lib/supabase.js'
import { allow, logAdmin } from './common.js'

export const systemRouter = Router()

const BACKUP_SCOPE: Record<string, string[]> = {
  core: ['profiles', 'platform_settings', 'verified_badges', 'admin_users', 'system_announcements', 'verification_requests', 'admin_audit_log', 'help_support_tickets', 'help_support_messages', 'recovery_requests'],
  content: ['posts', 'comments', 'replies', 'stories', 'likes', 'follows', 'saved_items', 'saved_posts', 'content_reports', 'content_view_events'],
  all: [
    'profiles', 'platform_settings', 'verified_badges', 'admin_users', 'system_announcements', 'verification_requests', 'admin_audit_log',
    'help_support_tickets', 'help_support_messages', 'recovery_requests',
    'posts', 'comments', 'replies', 'stories', 'likes', 'follows', 'saved_items', 'saved_posts', 'content_reports', 'content_view_events',
    'messages', 'conversations', 'notifications', 'chat_groups', 'chat_group_members', 'ad_campaigns', 'wallet_transactions', 'banned_keywords', 'blocked_ips',
  ],
}

async function exportTable(table: string, maxRows = 50_000) {
  const rows: unknown[] = []
  const pageSize = 1000
  for (let from = 0; from < maxRows; from += pageSize) {
    const { data, error } = await admin.from(table).select('*').range(from, from + pageSize - 1)
    if (error) return { rows, error: error.message }
    rows.push(...(data ?? []))
    if ((data ?? []).length < pageSize) return { rows, error: null }
  }
  return { rows, error: `Export stopped at ${maxRows} rows.` }
}

systemRouter.get('/system', allow('system:read'), async (_req, res) => {
  const mem = process.memoryUsage()
  const [dbReachable, authReachable, health, lastBackup, pendingModeration] = await Promise.all([
    admin.from('profiles').select('id').limit(1).then(({ error }) => !error),
    admin.auth.admin.listUsers({ page: 1, perPage: 1 }).then(({ error }) => !error),
    admin.rpc('admin_database_health'),
    admin.from('admin_audit_log').select('created_at, details, admin_id').eq('action', 'backup_export').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    admin.from('moderation_queue').select('*', { count: 'exact', head: true }).in('status', ['pending', 'failed']),
  ])
  res.json({
    server: {
      node: process.version,
      platform: `${os.type()} ${os.release()}`,
      pid: process.pid,
      uptime_seconds: Math.round(process.uptime()),
      memory: { rss_mb: Math.round(mem.rss / 1048576), heap_used_mb: Math.round(mem.heapUsed / 1048576), heap_total_mb: Math.round(mem.heapTotal / 1048576) },
      load_average: os.loadavg().map((value) => Math.round(value * 100) / 100),
      cpu_count: os.cpus().length,
      total_memory_mb: Math.round(os.totalmem() / 1048576),
      free_memory_mb: Math.round(os.freemem() / 1048576),
      env: process.env.NODE_ENV ?? 'development',
    },
    checks: { database_reachable: dbReachable, supabase_auth_reachable: authReachable, moderation_backlog: pendingModeration.count ?? 0 },
    database: health.error ? { error: 'Apply migration 20270140000000_admin_panel.sql to enable database health details.' } : health.data,
    errors: recentErrors(),
    backup: { last_export_at: lastBackup.data?.created_at ?? null, last_export: lastBackup.data?.details ?? null, scopes: Object.keys(BACKUP_SCOPE) },
  })
})

systemRouter.get('/system/backup', allow('backup:write'), async (req, res) => {
  const scope = typeof req.query.scope === 'string' && req.query.scope in BACKUP_SCOPE ? req.query.scope : 'core'
  const tables: Record<string, unknown[]> = {}
  const errors: Record<string, string> = {}
  for (const table of BACKUP_SCOPE[scope]) {
    const result = await exportTable(table)
    tables[table] = result.rows
    if (result.error) errors[table] = result.error
  }
  const payload = {
    exported_at: new Date().toISOString(),
    scope,
    application: 'KikiChat',
    note: 'Application-level JSON export. For full database backups, use Supabase Database > Backups / Point-in-time recovery.',
    tables,
    errors,
  }
  await logAdmin(req, 'backup_export', scope, { rows: Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length])), errors })
  if (req.query.download === '1') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="kikichat-${scope}-backup-${new Date().toISOString().slice(0, 10)}.json"`)
  }
  res.send(JSON.stringify(payload))
})

systemRouter.get('/system/backup/:table', allow('backup:write'), async (req, res) => {
  const table = String(req.params.table)
  if (!Object.values(BACKUP_SCOPE).some((tables) => tables.includes(table))) throw new ApiError(400, 'bad_request', 'That table is not available for export.')
  const result = await exportTable(table)
  res.json({ table, rows: result.rows, error: result.error, exported_at: new Date().toISOString() })
})
