import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { requireAdmin } from './admin/common.js'
import { dashboardRouter } from './admin/dashboard.js'
import { usersRouter } from './admin/users.js'
import { verificationRouter } from './admin/verification.js'
import { rolesRouter } from './admin/roles.js'
import { contentRouter } from './admin/content.js'
import { reportsRouter } from './admin/reports.js'
import { operationsRouter } from './admin/operations.js'
import { securityRouter } from './admin/security.js'
import { systemRouter } from './admin/system.js'
import { appealsAdminRouter } from './admin/appeals.js'
import { aiAdminRouter } from './admin/ai.js'

/**
 * Dedicated Admin Panel API (`/api/admin/panel`). Every route requires a signed-in user whose
 * admin_users row carries the permission checked by the route. The older `/api/admin` routes stay
 * available for the website's inline admin view and enforce the same role permissions.
 */
export const adminPanelRouter = Router()
adminPanelRouter.use(requireAuth, requireAdmin)
adminPanelRouter.use('/dashboard', dashboardRouter)
adminPanelRouter.use('/users', usersRouter)
adminPanelRouter.use('/verification', verificationRouter)
adminPanelRouter.use('/roles', rolesRouter)
adminPanelRouter.use('/', contentRouter)
adminPanelRouter.use('/', reportsRouter)
adminPanelRouter.use('/', operationsRouter)
adminPanelRouter.use('/', securityRouter)
adminPanelRouter.use('/', systemRouter)
adminPanelRouter.use('/', appealsAdminRouter)
adminPanelRouter.use('/ai', aiAdminRouter)
