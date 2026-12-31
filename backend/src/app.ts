import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { env } from './config/env.js'
import { admin } from './lib/supabase.js'
import { errorHandler, notFound } from './middleware/error.js'
import { authRouter } from './routes/auth.js'
import { musicRouter } from './routes/music.js'
import { adminRouter } from './routes/admin.js'
import { adminAuthRouter } from './routes/admin/auth.js'
import { adminPanelRouter } from './routes/adminPanel.js'
import { verificationRouter } from './routes/verification.js'
import { publicInfoRouter } from './routes/public.js'
import { blockedIpGuard } from './middleware/blockedIps.js'
import { contentRouter } from './routes/content.js'
import { groupsRouter } from './routes/groups.js'
import { reportsRouter } from './routes/reports.js'
import { aiRouter } from './routes/ai.js'
import { helpRouter } from './routes/help.js'
import { recoveryRouter } from './routes/recovery.js'
import { appealsRouter } from './routes/appeals.js'

export const app = express()

app.set('trust proxy', env.TRUST_PROXY)
app.use(helmet())
app.use(cors({
  origin: env.clientOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
}))
app.use(express.json({ limit: '20kb' }))
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
// A blocked address cannot use the API at all (managed from Admin Panel > Security).
app.use('/api', blockedIpGuard)

export async function checkDatabase() {
  const { error } = await admin.from('profiles').select('id').limit(1)
  if (error) return `Cannot read the profiles table: ${error.message || 'no response from Supabase'}`
  const authCheck = await admin.auth.admin.listUsers({ page: 1, perPage: 1 })
  if (authCheck.error) return `Cannot access Supabase Auth: ${authCheck.error.message}`
  const migrationCheck = await admin.rpc('auth_email_exists', { check_email: 'health@example.invalid' })
  if (migrationCheck.error) return 'Required migration 20261225010000_auth_upgrade.sql is missing. Apply both backend migration files in Supabase SQL Editor.'
  const otpMigrationCheck = await admin.rpc('find_pending_email_otp_user', { p_email: 'health@example.invalid' })
  if (otpMigrationCheck.error) return 'Required migration 20261225020000_email_otp.sql is missing. Apply all backend migrations in Supabase SQL Editor.'
  const resendLimitCheck = await admin.rpc('otp_resend_allowance_ready')
  if (resendLimitCheck.error) return 'Required migration 20261225030000_otp_resend_allowance.sql is missing. Apply all backend migrations in Supabase SQL Editor.'
  return null
}

const running = { status: 'ok', message: 'KikiChat Backend is running' }

// Render's health check: only says the process is up, so a database hiccup cannot block a deploy.
app.get('/', (_req, res) => {
  res.json(running)
})

// Also checks the database, the Auth service and the required migrations.
app.get('/api/health', async (_req, res) => {
  const problem = await checkDatabase()
  if (!problem) return void res.json(running)
  console.error(problem)
  res.status(503).json({ status: 'degraded', error: problem })
})

let maintenanceMode = false
let maintenanceMessage = 'KikiChat is temporarily unavailable for scheduled maintenance. Please try again shortly.'
let maintenanceCheckedAt = 0
app.use('/api', async (req, res, next) => {
  if (req.path === '/health' || req.path.startsWith('/admin') || req.path === '/auth/login' || req.path === '/auth/logout' || req.path === '/settings/public') return next()
  if (Date.now() - maintenanceCheckedAt > 30_000) {
    maintenanceCheckedAt = Date.now()
    const settings = await admin.from('platform_settings').select('key, value').in('key', ['maintenance_mode', 'maintenance_message'])
    if (!settings.error) {
      for (const row of settings.data ?? []) {
        if (row.key === 'maintenance_mode') maintenanceMode = row.value === true
        if (row.key === 'maintenance_message' && typeof row.value === 'string' && row.value.trim()) maintenanceMessage = row.value
      }
    }
  }
  if (maintenanceMode) return res.status(503).json({ message: maintenanceMessage })
  next()
})

app.use('/api/auth', authRouter)
app.use('/api/music', musicRouter)
app.use('/api/verification', verificationRouter)
app.use('/api', publicInfoRouter)
app.use('/api/admin/auth', adminAuthRouter)
app.use('/api/admin/panel', adminPanelRouter)
app.use('/api/admin', adminRouter)
app.use('/api/content', contentRouter)
app.use('/api/groups', groupsRouter)
app.use('/api/reports', reportsRouter)
app.use('/api/ai', aiRouter)
app.use('/api/help', helpRouter)
app.use('/api/recovery', recoveryRouter)
app.use('/api/appeals', appealsRouter)
app.use(notFound)
app.use(errorHandler)
