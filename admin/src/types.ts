export type AdminRole = 'super_admin' | 'moderator' | 'support_agent'

export type AdminSession = {
  access_token: string
  refresh_token?: string
  expires_at?: number
}

export type AdminIdentity = {
  admin: boolean
  role: AdminRole | null
  userId: string
  email?: string | null
}

export type Overview = Record<string, number>

export type BadgeTier = 'blue' | 'white'

export type UserRow = {
  verification: BadgeTier | null
  id: string
  email?: string
  username?: string
  full_name?: string
  banned: boolean
  adminRole: AdminRole | null
}

export type UserPage = {
  users: UserRow[]
  page: number
  perPage: number
  hasMore: boolean
}

export type PostRow = {
  id: string
  user_id: string
  caption?: string
  media_type?: string
  media_url?: string
  created_at: string
}

export type ReportRow = {
  id: string
  reporter_id: string
  target_type: 'post' | 'comment' | 'user' | 'story'
  target_id: string
  reason: string
  details?: string
  status: 'pending' | 'reviewed' | 'actioned' | 'dismissed'
  created_at: string
}

export type SupportTicket = {
  id: string
  user_id: string
  subject: string
  category: string
  priority: string
  status: string
  description: string
  created_at: string
  updated_at?: string
}

export type TicketMessage = {
  id: string
  sender_role: string
  body: string
  created_at: string
}

export type RecoveryReport = {
  id: string
  reference: string
  email: string
  phone: string
  username: string
  details: string
  email_matches: boolean
  matched_user_id: string | null
  status: string
  admin_note: string
  created_at: string
}

export type AdminMember = {
  user_id: string
  role: AdminRole
  created_at: string
  email: string | null
  username?: string | null
  full_name?: string | null
}

export type AuditLog = {
  id: number
  admin_id: string | null
  action: string
  target?: string | null
  created_at: string
}

export type Announcement = {
  id: string
  title: string
  body: string
  severity: string
  is_published: boolean
  created_at: string
}

export type PlatformSetting = {
  key: string
  value: boolean
  description: string | null
  updated_at?: string
}
