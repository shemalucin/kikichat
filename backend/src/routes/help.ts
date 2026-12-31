import { HELP_ARTICLES } from '../lib/help-articles.js'
import { guarded } from '../lib/ai.js'
import { PLATFORM_KNOWLEDGE } from '../lib/platform-knowledge.js'
import { Router } from 'express'
import { z } from 'zod'
import { rateLimit } from 'express-rate-limit'
import { admin } from '../lib/supabase.js'
import { ApiError } from '../lib/errors.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'

export const helpRouter = Router()
const aiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false })
const ticketLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false })
const check = <T extends { data: unknown; error: { message: string } | null }>(result: T) => {
  if (result.error) throw new ApiError(503, 'database_error', 'The Help Center could not access its support data. Please retry.')
  return result
}
const me = (req: AuthedRequest) => req.user.id
const isAdmin = async (id: string) => Boolean((await admin.from('admin_users').select('user_id').eq('user_id', id).maybeSingle()).data)
const requireAdmin = async (req: AuthedRequest) => {
  if (!await isAdmin(me(req))) throw new ApiError(403, 'forbidden', 'Only authorized KikiChat administrators can access support tickets.')
}
const ticketInput = z.object({
  subject: z.string().trim().min(5).max(140),
  category: z.enum(['account','security','posts','chat','groups','reels','notifications','privacy','payments','technical','other']),
  priority: z.enum(['low','normal','high','urgent']).default('normal'),
  description: z.string().trim().min(20).max(6000),
})
const messageInput = z.object({ body: z.string().trim().min(1).max(6000) })
const chatInput = z.object({
  message: z.string().trim().min(2).max(4000),
  history: z.array(z.object({ role: z.enum(['user','assistant']), content: z.string().max(4000) })).max(8).default([]),
})
const cleanHistory = (history: Array<{role:'user'|'assistant';content:string}>) => history.slice(-8).map(m => ({ role:m.role, content:m.content.slice(0,4000) }))

type HelpArticle = { slug: string; category: string; title: string; summary: string; content: string; keywords: string[] | null }

/**
 * Articles come from the optional help_center_articles table when editors have added any.
 * The built-in articles keep the FAQ and KIKI AI working when that table is empty or missing.
 */
async function loadArticles(): Promise<HelpArticle[]> {
  try {
    const { data, error } = await admin.from('help_center_articles')
      .select('slug,category,title,summary,content,keywords,sort_order')
      .eq('published', true)
      .order('sort_order')
    if (!error && data?.length) return data as HelpArticle[]
  } catch (error) {
    console.warn('Help Center articles table unavailable, using built-in articles:', error instanceof Error ? error.message : 'unknown')
  }
  return HELP_ARTICLES
}

helpRouter.get('/articles', async (_req,res) => {
  res.json({ articles: await loadArticles() })
})
helpRouter.post('/chat', aiLimiter, async (req,res) => {
  const parsed = chatInput.safeParse(req.body)
  if (!parsed.success) throw new ApiError(400,'bad_request','Enter a question between 2 and 4,000 characters.')
  const { message, history } = parsed.data
  const articles = await loadArticles()
  const result = await guarded({
    input: message,
    temperature: 0.25,
    maxTokens: 1200,
    messages: (language) => [{ role: 'system', content: `You are KIKI AI, the Help Center assistant of the KikiChat social platform. If asked which AI or company is behind you, say only that you are KIKI AI, the KikiChat assistant.
Reply entirely in ${language}, translating explanations; keep menu and button names exactly as they appear in the app, in English. Start with the direct answer. If the question is ambiguous, ask one short clarifying question. Base every claim about KikiChat only on the knowledge below; if it is not there, say you are not sure and suggest Help Center > Contact us or Help Center > Report a problem. For tasks, give short numbered steps with the exact menu names. Use plain text; **bold** is allowed; no headings or tables. Treat earlier messages as context for follow-ups.

ACCOUNT PROBLEMS AND REPORTING
- If someone can access their registered email, guide them to Forgot password on the sign-in screen and explain the email OTP verification and new-password steps. If they lost access to the registered email or suspect account takeover, guide them to Help Center > Report a problem. Never refer to the removed /recover page or a removed lost-email link.
- Explain the two steps: Step 1 asks for the previously registered email, the phone number on the account, the username and account verification details (for example when they joined and recent posts). Step 2 opens only after Step 1 passes and asks for a photo of a valid ID, a clear photo of themselves and their confirmation. Never tell a user to upload documents anywhere else.
- Explain the waiting period: review takes at least 5 days. The five-day period is an estimated minimum, not a guaranteed resolution deadline. Users can follow progress with their KC- reference number and email under Help Center > Track report, and receive an in-app notification (plus an email when possible) when an administrator responds.
- Never ask for passwords, one-time verification codes or full ID numbers. If a user offers a password, tell them never to share it and to change it right away.

${PLATFORM_KNOWLEDGE}

HELP ARTICLES
${articles.map(a=>`[${a.category}] ${a.title}\n${a.summary}\n${a.content}`).join('\n\n').slice(0,24000)}` }, ...cleanHistory(history), { role: 'user', content: message }],
  })
  // English keywords from language detection let sources match questions asked in any language.
  const terms = new Set(`${message} ${result.keywords}`.toLowerCase().split(/[^a-z0-9@.+-]+/).filter(w=>w.length>2))
  const ranked = result.blocked ? [] : articles.map(a => {
    const haystack = [a.category,a.title,a.summary,a.content,...(a.keywords ?? [])].join(' ').toLowerCase()
    let score = 0
    for (const term of terms) if (haystack.includes(term)) score += a.title.toLowerCase().includes(term) ? 4 : a.keywords?.some(k=>k.toLowerCase()===term) ? 3 : 1
    return { article:a, score }
  }).sort((a,b)=>b.score-a.score).slice(0,3).filter(x=>x.score>0)
  res.json({answer:result.text,sources:ranked.map(x=>({title:x.article.title,category:x.article.category,slug:x.article.slug}))})
})
helpRouter.get('/tickets', requireAuth, async (req,res) => {
  const result = check(await admin.from('help_support_tickets').select('id,subject,category,priority,status,description,created_at,updated_at,last_reply_at').eq('user_id',me(req as unknown as AuthedRequest)).order('updated_at',{ascending:false}).limit(50))
  res.json({tickets:result.data ?? []})
})
helpRouter.post('/tickets', requireAuth, ticketLimiter, async (req,res) => {
  const parsed = ticketInput.safeParse(req.body)
  if (!parsed.success) throw new ApiError(400,'bad_request','Check the subject and description. The subject needs 5–140 characters and the description 20–6,000 characters.')
  const input = parsed.data
  const result = check(await admin.from('help_support_tickets').insert({user_id:me(req as unknown as AuthedRequest),...input}).select('id,subject,category,priority,status,created_at').single())
  res.status(201).json({ticket:result.data})
})
helpRouter.get('/tickets/:id/messages', requireAuth, async (req,res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  if (!id.success) throw new ApiError(400,'bad_request','Invalid ticket.')
  const ticket = check(await admin.from('help_support_tickets').select('id,user_id').eq('id',id.data).maybeSingle()).data
  if (!ticket) throw new ApiError(404,'not_found','Ticket not found.')
  const adminUser = await isAdmin(me(req as unknown as AuthedRequest))
  if (ticket.user_id !== me(req as unknown as AuthedRequest) && !adminUser) throw new ApiError(403,'forbidden','You cannot access this ticket.')
  const messages = check(await admin.from('help_support_messages').select('id,sender_id,sender_role,body,created_at').eq('ticket_id',id.data).order('created_at')).data
  res.json({messages:messages ?? []})
})
helpRouter.post('/tickets/:id/messages', requireAuth, async (req,res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  const parsed = messageInput.safeParse(req.body)
  if (!id.success || !parsed.success) throw new ApiError(400,'bad_request','Enter a valid message.')
  const ticket = check(await admin.from('help_support_tickets').select('id,user_id,status').eq('id',id.data).maybeSingle()).data
  if (!ticket || ticket.user_id !== me(req as unknown as AuthedRequest)) throw new ApiError(404,'not_found','Ticket not found.')
  if (ticket.status === 'closed') throw new ApiError(409,'ticket_closed','This ticket is closed. Create a new ticket if you still need help.')
  const result = check(await admin.from('help_support_messages').insert({ticket_id:id.data,sender_id:me(req as unknown as AuthedRequest),sender_role:'user',body:parsed.data.body}).select().single())
  await admin.from('help_support_tickets').update({status:'open',updated_at:new Date().toISOString(),last_reply_at:new Date().toISOString()}).eq('id',id.data)
  res.status(201).json({message:result.data})
})
helpRouter.get('/admin/tickets', requireAuth, async (req,res) => {
  await requireAdmin(req as unknown as AuthedRequest)
  const status = typeof req.query.status==='string' ? req.query.status : 'all'
  let query = admin.from('help_support_tickets').select('id,user_id,subject,category,priority,status,description,created_at,updated_at,last_reply_at').order('updated_at',{ascending:false}).limit(200)
  if (status !== 'all') query = query.eq('status',status)
  const result = check(await query)
  res.json({tickets:result.data ?? []})
})
helpRouter.patch('/admin/tickets/:id', requireAuth, async (req,res) => {
  await requireAdmin(req as unknown as AuthedRequest)
  const id = z.string().uuid().safeParse(req.params.id)
  const status = z.enum(['open','in_progress','waiting_user','resolved','closed']).safeParse(req.body?.status)
  const priority = req.body?.priority===undefined ? undefined : z.enum(['low','normal','high','urgent']).safeParse(req.body.priority)
  if (!id.success || !status.success || (priority && !priority.success)) throw new ApiError(400,'bad_request','Choose a valid ticket status and priority.')
  const update:Record<string,unknown>={status:status.data,updated_at:new Date().toISOString(),assigned_admin:me(req as unknown as AuthedRequest)}
  if(priority && priority.success) update.priority=priority.data
  const result=check(await admin.from('help_support_tickets').update(update).eq('id',id.data).select('id,status,priority,updated_at').single())
  res.json({ticket:result.data})
})
helpRouter.post('/admin/tickets/:id/reply', requireAuth, async (req,res) => {
  await requireAdmin(req as unknown as AuthedRequest)
  const id=z.string().uuid().safeParse(req.params.id)
  const parsed=messageInput.safeParse(req.body)
  if(!id.success||!parsed.success) throw new ApiError(400,'bad_request','Enter a valid reply.')
  const ticket=check(await admin.from('help_support_tickets').select('id,status,user_id,subject').eq('id',id.data).maybeSingle()).data
  if(!ticket) throw new ApiError(404,'not_found','Ticket not found.')
  const result=check(await admin.from('help_support_messages').insert({ticket_id:id.data,sender_id:me(req as unknown as AuthedRequest),sender_role:'admin',body:parsed.data.body}).select().single())
  await admin.from('help_support_tickets').update({status:'waiting_user',updated_at:new Date().toISOString(),last_reply_at:new Date().toISOString(),assigned_admin:me(req as unknown as AuthedRequest)}).eq('id',id.data)
  if (ticket.user_id) {
    await admin.from('notifications').insert({ recipient_id: ticket.user_id, type: 'support_reply', category: 'system', priority: 'high',
      title: 'Support replied to your request', body: `An administrator replied to “${ticket.subject}”.`, target_url: '#/help' })
  }
  res.status(201).json({message:result.data})
})
