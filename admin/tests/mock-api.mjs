// Local preview API for the Admin Panel (no Supabase or Render needed).
// Run: node admin/tests/mock-api.mjs   then open the admin dev server with ?api=http://localhost:10000
// Every handler returns representative fixture data with the same shapes as the real backend.
import { createServer } from 'node:http'

const PORT = Number(process.env.MOCK_ADMIN_PORT || 10000)
const ORIGIN = process.env.MOCK_ADMIN_ORIGIN || 'http://localhost:5174'

const svg = (bg, label) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="100%" height="100%" fill="${bg}"/><text x="50%" y="55%" fill="#fff" font-family="sans-serif" font-size="16" text-anchor="middle">${label}</text></svg>`)
const now = Date.now()
const iso = (daysAgo) => new Date(now - daysAgo * 86_400_000).toISOString()
const day = (daysAgo) => iso(daysAgo).slice(0, 10)

const admin = { id: '00000000-0000-4000-8000-0000000000aa', email: 'admin@kiki.test', role: 'super_admin',
  permissions: ['dashboard:read','users:read','users:write','users:delete','verification:read','verification:review','roles:read','roles:write','moderation:read','moderation:write','reports:read','reports:write','support:read','support:write','announcements:read','announcements:write','settings:read','settings:write','logs:read','security:read','security:write','monetization:read','monetization:write','trending:read','trending:write','system:read','backup:write'],
  profile: { id: '00000000-0000-4000-8000-0000000000aa', username: 'kiki_admin', full_name: 'Kiki Admin', avatar_url: null } }
const session = { access_token: 'mock-access-token', refresh_token: 'mock-refresh-token', expires_at: Math.floor(now / 1000) + 3600 }

const users = [
  { id: '11111111-1111-4111-8111-111111111111', username: 'kiki_creator', full_name: 'Aline Creative', avatar_url: svg('#FF8000', 'AC'), email: 'aline@kiki.test', email_confirmed: true, account_status: 'active', role: null, badges: ['verified'], created_at: iso(40), last_seen_at: iso(0.01), last_sign_in_at: iso(0.01), shadow_banned: false, warning_count: 0 },
  { id: '22222222-2222-4222-8222-222222222222', username: 'bob_beats', full_name: 'Bob Beatmaker', avatar_url: svg('#0ea5e9', 'BB'), email: 'bob@kiki.test', email_confirmed: true, account_status: 'suspended', suspended_until: iso(-5), role: null, badges: ['premium'], created_at: iso(22), last_seen_at: iso(1), last_sign_in_at: iso(1), shadow_banned: false, warning_count: 1, moderation_note: 'Suspended for spam links' },
  { id: '33333333-3333-4333-8333-333333333333', username: 'quiet_user', full_name: 'Diane Quiet', avatar_url: svg('#7c3aed', 'DQ'), email: 'diane@kiki.test', email_confirmed: true, account_status: 'active', role: null, badges: [], created_at: iso(10), last_seen_at: iso(2), shadow_banned: true, shadow_banned_at: iso(1), warning_count: 0 },
  { id: '44444444-4444-4444-8444-444444444444', username: 'support_sam', full_name: 'Sam Support', avatar_url: svg('#16a34a', 'SS'), email: 'sam@kiki.test', email_confirmed: true, account_status: 'active', role: 'support_agent', badges: [], created_at: iso(60), last_sign_in_at: iso(0.2), shadow_banned: false, warning_count: 0 },
  { id: '55555555-5555-4555-8555-555555555555', username: 'banned_brian', full_name: 'Brian Banned', avatar_url: svg('#334155', 'BB'), email: 'brian@kiki.test', email_confirmed: false, account_status: 'banned_forever', role: null, badges: [], created_at: iso(5), shadow_banned: false, warning_count: 3 },
]
const posts = [
  { id: 'p1', user_id: users[0].id, caption: 'Sunset over Kigali #rwanda #goldenhour', media_type: 'image', media_url: svg('#0ea5e9', 'Photo'), thumbnail_url: null, moderation_status: 'approved', is_pinned: true, pinned_until: iso(-6), created_at: iso(2), profiles: { id: users[0].id, username: 'kiki_creator', full_name: 'Aline Creative', avatar_url: users[0].avatar_url }, views: 120, likes: 18, comments: 4, score: 1000012 },
  { id: 'p2', user_id: users[1].id, caption: 'Check out my new track', media_type: 'video', media_url: 'https://media.test/clip.mp4', thumbnail_url: svg('#334155', 'Video'), moderation_status: 'review', is_pinned: false, pinned_until: null, created_at: iso(1), profiles: { id: users[1].id, username: 'bob_beats', full_name: 'Bob Beatmaker', avatar_url: users[1].avatar_url }, views: 44, likes: 3, comments: 1, score: 48 },
  { id: 'p3', user_id: users[0].id, caption: 'Behind the scenes at the studio', media_type: 'image', media_url: svg('#16a34a', 'Studio'), thumbnail_url: null, moderation_status: 'approved', is_pinned: false, pinned_until: null, created_at: iso(4), profiles: { id: users[0].id, username: 'kiki_creator', full_name: 'Aline Creative', avatar_url: users[0].avatar_url }, views: 80, likes: 11, comments: 2, score: 90 },
]

const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' }); res.end(status === 204 ? undefined : JSON.stringify(body)) }
const readBody = (req) => new Promise((resolve) => { let data = ''; req.on('data', (chunk) => { data += chunk }); req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}) } catch { resolve({}) } }) })

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, null)
  const url = new URL(req.url, `http://localhost:${PORT}`)
  const path = url.pathname
  const page = Math.max(1, Number(url.searchParams.get('page') || 1))
  const limit = Math.max(1, Number(url.searchParams.get('limit') || 25))

  if (path === '/api/admin/auth/login' && req.method === 'POST') {
    const body = await readBody(req)
    if (body.email === 'admin@kiki.test' && body.password === 'Admin1234') return json(res, 200, { session, admin })
    return json(res, 401, { error: { code: 'invalid_credentials', message: 'Incorrect email or password.' } })
  }
  if (path === '/api/admin/auth/refresh') return json(res, 200, { session, admin })
  if (!String(req.headers.authorization || '').startsWith('Bearer ')) return json(res, 401, { error: { code: 'unauthorized', message: 'Sign in to continue.' } })
  if (path === '/api/admin/auth/me') return json(res, 200, { admin })
  if (path === '/api/admin/auth/logout') return json(res, 204, null)
  if (path === '/api/admin/auth/change-password') return json(res, 200, { ok: true })

  if (path === '/api/admin/panel/dashboard') {
    const series = (base) => Array.from({ length: 14 }, (_, i) => ({ day: day(13 - i), count: Math.max(0, Math.round(base + Math.sin(i) * 3 + i / 2)) }))
    return json(res, 200, {
      stats: { total_users: 1284, new_users_today: 14, online_users: 37, active_users_7d: 412, total_posts: 3420, total_videos: 188, total_comments: 9120, total_stories: 670, active_stories: 23, messages_24h: 1280, pending_reports: 6, pending_verifications: 3, pending_tickets: 4, pending_ai_requests: 1, pending_moderation: 9, admins: 3, verified_badges: 42, premium_badges: 18, suspended_users: 5, banned_users: 2, shadow_banned_users: 1, pinned_posts: 1 },
      growth: { days: Array.from({ length: 14 }, (_, i) => day(13 - i)), signups: series(8), posts: series(18), stories: series(4), comments: series(30) },
      recent: { users: users.slice(0, 3).map((u) => ({ id: u.id, username: u.username, full_name: u.full_name, avatar_url: u.avatar_url, created_at: u.created_at, account_status: u.account_status })), posts: posts.map((p) => ({ id: p.id, caption: p.caption, media_type: p.media_type, thumbnail_url: p.thumbnail_url, media_url: p.media_url, moderation_status: p.moderation_status, created_at: p.created_at, profiles: p.profiles })), reports: [{ id: 'r1', target_type: 'post', target_id: 'p2', reason: 'spam', status: 'pending', created_at: iso(0.2) }, { id: 'r2', target_type: 'comment', target_id: 'c1', reason: 'harassment', status: 'pending', created_at: iso(0.5) }] },
      checked_at: new Date().toISOString(),
    })
  }
  if (path === '/api/admin/panel/users') {
    const status = url.searchParams.get('status') || 'all'
    const q = (url.searchParams.get('query') || '').toLowerCase()
    let list = users.filter((u) => status === 'all' || (status === 'suspended' && u.account_status.startsWith('suspended')) || (status === 'banned' && u.account_status === 'banned_forever') || (status === 'shadowbanned' && u.shadow_banned) || u.account_status === status || u.badges.includes(status))
    if (q) list = list.filter((u) => [u.username, u.full_name, u.email].some((v) => String(v).toLowerCase().includes(q)))
    const start = (page - 1) * limit
    return json(res, 200, { users: list.slice(start, start + limit), total: list.length, page, limit })
  }
  const userId = /^\/api\/admin\/panel\/users\/([0-9a-f-]+)$/.exec(path)?.[1]
  if (userId && req.method === 'GET') {
    const user = users.find((u) => u.id === userId) || users[0]
    return json(res, 200, { user: { ...user, biography: 'KikiChat creator', website: 'https://kiki.test', auth_created_at: user.created_at }, role: user.role, badges: user.badges, counts: { posts: 24, comments: 86, stories: 12, followers: 540, following: 122 }, reports: [], violations: [{ id: 'v1', category: 'spam', severity: 'medium', strike_number: 1, summary: 'Automated spam check', review_status: 'confirmed', created_at: iso(6) }], verification_requests: [{ id: 'vr1', kind: 'verified', reason: 'Public creator on KikiChat', status: 'approved', review_note: 'Looks good', created_at: iso(9) }], recent_posts: posts.slice(0, 2).map((p) => ({ id: p.id, caption: p.caption, media_type: p.media_type, moderation_status: p.moderation_status, created_at: p.created_at })), transactions: [{ id: 't1', kind: 'subscription', amount_cents: 999, currency: 'USD', status: 'completed', note: 'Monthly', created_at: iso(3) }] })
  }
  if (path.startsWith('/api/admin/panel/users/') && req.method !== 'GET') return json(res, 200, { ok: true })
  if (path === '/api/admin/panel/verification') {
    const status = url.searchParams.get('status') || 'pending'
    const requests = [
      { id: 'vr1', user_id: users[0].id, kind: 'verified', reason: 'I am a public figure and music creator on KikiChat with a growing audience.', status: 'pending', review_note: '', reviewed_by: null, reviewed_at: null, created_at: iso(1), badges: ['verified'], profiles: { id: users[0].id, username: 'kiki_creator', full_name: 'Aline Creative', avatar_url: users[0].avatar_url } },
      { id: 'vr2', user_id: users[1].id, kind: 'premium', reason: 'Independent artist releasing music every week.', status: 'approved', review_note: 'Verified artist', reviewed_by: admin.id, reviewed_at: iso(3), created_at: iso(5), badges: ['premium'], profiles: { id: users[1].id, username: 'bob_beats', full_name: 'Bob Beatmaker', avatar_url: users[1].avatar_url } },
    ].filter((r) => status === 'all' || r.status === status)
    return json(res, 200, { requests, total: requests.length, page, limit })
  }
  if (path.startsWith('/api/admin/panel/verification') && req.method !== 'GET') return json(res, 200, { ok: true })
  if (path === '/api/admin/panel/roles') {
    const perms = admin.permissions
    const mk = (role, label, description, list) => ({ role, label, description, permissions: list, admins: users.filter((u) => u.role === role) })
    return json(res, 200, {
      roles: [mk('super_admin', 'Super Admin', 'Full control of every module, setting and administrator.', perms), mk('moderator', 'Moderator', 'Reviews content, reports, verification requests and trending.', ['dashboard:read','users:read','verification:read','verification:review','moderation:read','moderation:write','reports:read','reports:write','trending:read','trending:write','logs:read','announcements:read','support:read']), mk('support_agent', 'Support Agent', 'Helps users through support tickets and account lookup.', ['dashboard:read','users:read','verification:read','support:read','support:write','announcements:read'])],
      admins: [{ id: admin.id, email: admin.email, username: admin.profile.username, full_name: admin.profile.full_name, avatar_url: null, role: 'super_admin', created_at: iso(90), last_sign_in_at: iso(0.001) }, { id: users[3].id, email: users[3].email, username: users[3].username, full_name: users[3].full_name, avatar_url: users[3].avatar_url, role: 'support_agent', created_at: iso(12), last_sign_in_at: iso(0.2) }],
      permissions: perms,
    })
  }
  if (path.startsWith('/api/admin/panel/roles') && req.method !== 'GET') return json(res, 200, { ok: true })
  if (path === '/api/admin/panel/content') return json(res, 200, { items: posts.map((p) => ({ id: p.id, type: 'post', author_id: p.user_id, text: p.caption, media_type: p.media_type, media_url: p.media_url, thumbnail_url: p.thumbnail_url, moderation_status: p.moderation_status, flags: { shadow_hidden: false, is_pinned: p.is_pinned }, created_at: p.created_at, author: p.profiles, metrics: { likes: p.likes, comments: p.comments } })), total: posts.length, page, limit })
  if (path.startsWith('/api/admin/panel/content') && req.method !== 'GET') return json(res, 200, { ok: true })
  if (path === '/api/admin/panel/trending') return json(res, 200, { trending: posts, pinned: posts.filter((p) => p.is_pinned), hashtags: [{ tag: '#rwanda', count: 42 }, { tag: '#goldenhour', count: 18 }, { tag: '#afrobeats', count: 11 }] })
  if (path.startsWith('/api/admin/panel/trending') && req.method !== 'GET') return json(res, 200, { ok: true })
  if (path === '/api/admin/panel/reports') return json(res, 200, { reports: [{ id: 'r1', reporter_id: users[2].id, target_type: 'post', target_id: 'p2', reason: 'spam', details: 'Repeated promotional link in comments', status: 'pending', created_at: iso(0.2), reviewed_at: null, reporter: { id: users[2].id, username: 'quiet_user', full_name: 'Diane Quiet', avatar_url: users[2].avatar_url }, target: { id: 'p2', caption: 'Check out my new track', media_type: 'video', moderation_status: 'review' } }, { id: 'r2', reporter_id: users[0].id, target_type: 'user', target_id: users[1].id, reason: 'impersonation', details: 'Pretending to be another artist', status: 'pending', created_at: iso(1), reporter: { id: users[0].id, username: 'kiki_creator', full_name: 'Aline Creative', avatar_url: users[0].avatar_url }, target: { id: users[1].id, username: 'bob_beats', full_name: 'Bob Beatmaker', account_status: 'suspended' } }], total: 2, page, limit })
  if (path.startsWith('/api/admin/panel/reports') && req.method !== 'GET') return json(res, 200, { ok: true })
  if (path === '/api/admin/panel/requests') return json(res, 200, [{ id: 'ar1', requester_id: null, target_user_id: users[1].id, action: 'suspend', recommendation: 'Multiple trusted reports of spam links in public comments.', evidence: { reports: 4, confidence: 0.92 }, priority: 'high', created_at: iso(0.3) }])
  if (path.startsWith('/api/admin/panel/requests') && req.method !== 'GET') return json(res, 200, { ok: true })
  if (path === '/api/admin/panel/support/tickets') return json(res, 200, { tickets: [{ id: 't1', user_id: users[0].id, subject: 'Cannot sign in after password reset', category: 'account', priority: 'high', status: 'open', description: 'I requested a reset link but the page keeps loading forever.', created_at: iso(0.4), updated_at: iso(0.1), last_reply_at: null, user: { username: 'kiki_creator', full_name: 'Aline Creative', avatar_url: users[0].avatar_url }, user_email: users[0].email }], total: 1, page, limit })
  if (/^\/api\/admin\/panel\/support\/tickets\/[^/]+$/.test(path)) return json(res, 200, { ticket: { id: 't1', user_id: users[0].id, subject: 'Cannot sign in after password reset', category: 'account', priority: 'high', status: 'open', description: 'I requested a reset link but the page keeps loading forever.', created_at: iso(0.4), updated_at: iso(0.1), last_reply_at: null, user: { username: 'kiki_creator', full_name: 'Aline Creative', avatar_url: users[0].avatar_url }, user_email: users[0].email }, messages: [{ id: 'm1', sender_id: users[0].id, sender_role: 'user', body: 'Still stuck on the loading screen.', created_at: iso(0.1) }] })
  if (path.startsWith('/api/admin/panel/support') && req.method !== 'GET') return json(res, 200, { ok: true, notified: true, emailed: true })
  if (path === '/api/admin/panel/support/recovery') return json(res, 200, { reports: [{ id: 'rec1', reference: 'KC-8F2A1C', email: 'lost@kiki.test', phone: '+250 788 000 000', username: 'lost_account', details: 'My phone was stolen and I cannot receive the sign-in code any more. I can confirm recent posts.', email_matches: true, matched_user_id: users[2].id, status: 'submitted', admin_note: '', created_at: iso(2), updated_at: iso(2) }] })
  if (path === '/api/admin/panel/announcements' && req.method === 'GET') return json(res, 200, [{ id: 'a1', title: 'Scheduled maintenance on Sunday', body: 'KikiChat will be briefly unavailable between 02:00 and 02:30 UTC.', severity: 'warning', is_published: true, starts_at: iso(1), ends_at: iso(-2), created_at: iso(1) }])
  if (path.startsWith('/api/admin/panel/announcements') && req.method !== 'GET') return json(res, 201, { ok: true })
  if (path === '/api/admin/panel/broadcast') return json(res, 201, { sent: 1284, recipients: 1284 })
  if (path === '/api/admin/panel/settings' && req.method === 'GET') return json(res, 200, [
    { key: 'platform_name', value: 'KikiChat', description: 'Platform name shown across the product.', updated_at: iso(3) },
    { key: 'logo_url', value: '', description: 'Public logo URL used by the site and admin panel.', updated_at: iso(3) },
    { key: 'brand_color', value: '#FF8000', description: 'Primary accent color.', updated_at: iso(3) },
    { key: 'support_email', value: 'support@kiki.test', description: 'Support contact email shown in the Help Center.', updated_at: iso(3) },
    { key: 'maintenance_mode', value: false, description: 'Temporarily restrict platform access for maintenance.', updated_at: iso(3) },
    { key: 'maintenance_message', value: 'KikiChat is temporarily unavailable for scheduled maintenance. Please try again shortly.', description: 'Message shown while maintenance mode is on.', updated_at: iso(3) },
    { key: 'registration_enabled', value: true, description: 'Allow new users to register.', updated_at: iso(3) },
    { key: 'content_moderation_enabled', value: true, description: 'Enable automated content moderation.', updated_at: iso(3) },
    { key: 'ai_support_enabled', value: true, description: 'Enable AI-assisted Help Center replies.', updated_at: iso(3) },
    { key: 'terms_of_service', value: '', description: 'Terms of Service content override. Empty uses the built-in page.', updated_at: iso(3) },
    { key: 'privacy_policy', value: '', description: 'Privacy Policy content override. Empty uses the built-in page.', updated_at: iso(3) },
  ])
  if (path.startsWith('/api/admin/panel/settings/') && req.method === 'PUT') { const body = await readBody(req); return json(res, 200, { key: path.split('/').pop(), value: body.value, description: '', updated_at: new Date().toISOString() }) }
  if (path === '/api/admin/panel/logs') return json(res, 200, { logs: [{ id: 1, admin_id: admin.id, action: 'user_suspend', target: users[1].id, details: { days: 7, reason: 'Spam' }, ip: '203.0.113.5', created_at: iso(0.2), admin: { email: admin.email, username: 'kiki_admin', full_name: 'Kiki Admin' } }, { id: 2, admin_id: admin.id, action: 'review_verification', target: 'vr2', details: { status: 'approved' }, ip: '203.0.113.5', created_at: iso(3), admin: { email: admin.email, username: 'kiki_admin', full_name: 'Kiki Admin' } }], total: 2, page, limit })
  if (path === '/api/admin/panel/security') return json(res, 200, { login_attempts: [{ id: 1, scope: 'app', email: 'bob@kiki.test', ip: '198.51.100.23', success: false, reason: 'Invalid login credentials', created_at: iso(0.05) }, { id: 2, scope: 'admin', email: 'admin@kiki.test', ip: '203.0.113.5', success: true, reason: '', created_at: iso(0.01) }], blocked_ips: [{ ip: '198.51.100.23', reason: 'Repeated failed sign-ins', created_at: iso(0.02), expires_at: null }], banned_keywords: [{ id: 'k1', word: 'scamlink', severity: 'high', created_at: iso(2) }, { id: 'k2', word: 'freefollowers', severity: 'medium', created_at: iso(4) }], stats: { failed_admin_logins_24h: 0, failed_app_logins_24h: 12, blocked_ips: 1, banned_keywords: 2, suspicious_ips: [{ ip: '198.51.100.23', failures: 12, last_at: iso(0.05), emails: ['bob@kiki.test'] }] } })
  if (path.startsWith('/api/admin/panel/security') && req.method !== 'GET') return json(res, 200, { scanned: 800, applied: 0, matches: [] })
  if (path === '/api/admin/panel/monetization') return json(res, 200, { campaigns: [{ id: 'c1', title: 'Kiki Music Festival', body: 'Get tickets', advertiser_name: 'Kiki Events', target_url: 'https://events.kiki.test', image_url: null, placement: 'feed', status: 'pending', budget_cents: 50000, spent_cents: 0, starts_at: null, ends_at: null, created_at: iso(0.3) }, { id: 'c2', title: 'New EP out now', body: 'Listen on Kiki', advertiser_name: 'Kiki Sound', target_url: 'https://sound.kiki.test', image_url: null, placement: 'stories', status: 'approved', budget_cents: 20000, spent_cents: 4000, starts_at: iso(2), ends_at: iso(-5), created_at: iso(3) }], transactions: [{ id: 'tx1', user_id: users[0].id, kind: 'subscription', amount_cents: 999, currency: 'USD', status: 'completed', provider_ref: 'rcpt_123', note: 'Monthly premium', created_at: iso(1), profiles: { username: 'kiki_creator', full_name: 'Aline Creative' } }, { id: 'tx2', user_id: users[1].id, kind: 'payout', amount_cents: -4500, currency: 'USD', status: 'completed', provider_ref: 'po_77', note: 'Creator payout', created_at: iso(2), profiles: { username: 'bob_beats', full_name: 'Bob Beatmaker' } }], summary: { campaigns_total: 2, campaigns_pending: 1, campaigns_active: 1, budget_cents: 70000, spent_cents: 4000, revenue_cents: 999, payouts_cents: 4500, net_cents: -3501, pending_cents: 0, transactions: 2 } })
  if (path.startsWith('/api/admin/panel/monetization') && req.method !== 'GET') return json(res, 201, { ok: true })
  if (path === '/api/admin/panel/system') return json(res, 200, { server: { node: 'v22.12.0', platform: 'Linux 6.8', pid: 1234, uptime_seconds: 86500, memory: { rss_mb: 148, heap_used_mb: 62, heap_total_mb: 88 }, load_average: [0.21, 0.14, 0.09], cpu_count: 2, total_memory_mb: 2048, free_memory_mb: 1300, env: 'production' }, checks: { database_reachable: true, supabase_auth_reachable: true, moderation_backlog: 9 }, database: { database_bytes: 73400320, connections: 6, active_connections: 1, largest_tables: [{ table: 'messages', bytes: 24117248, rows: 91234 }, { table: 'posts', bytes: 15728640, rows: 3420 }, { table: 'profiles', bytes: 3145728, rows: 1284 }], checked_at: new Date().toISOString() }, errors: [{ at: iso(0.1), status: 503, code: 'database_error', message: 'The database request failed. Please retry in a moment.', method: 'GET', path: '/api/admin/panel/logs' }], backup: { last_export_at: iso(2), last_export: { rows: { profiles: 1284, posts: 3420 } }, scopes: ['core', 'content', 'all'] } })
  if (path === '/api/admin/panel/system/backup') return json(res, 200, { exported_at: new Date().toISOString(), scope: url.searchParams.get('scope') || 'core', application: 'KikiChat', tables: {} })
  return json(res, 404, { error: { code: 'not_found', message: `Mock API has no handler for ${req.method} ${path}` } })
})

server.listen(PORT, () => console.log(`Mock Admin API on http://localhost:${PORT} (origin ${ORIGIN})`))
