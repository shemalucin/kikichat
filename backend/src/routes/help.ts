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

helpRouter.use(requireAuth)
helpRouter.get('/articles', async (_req,res) => {
  const result = check(await admin.from('help_center_articles').select('id,slug,category,title,summary,content,keywords,sort_order').eq('published',true).order('sort_order'))
  res.json({ articles: result.data ?? [] })
})
helpRouter.post('/chat', aiLimiter, async (req,res) => {
  if (!process.env.NVIDIA_API_KEY?.trim()) throw new ApiError(503,'ai_not_configured','The AI assistant is temporarily unavailable. You can still submit a support ticket.')
  const parsed = chatInput.safeParse(req.body)
  if (!parsed.success) throw new ApiError(400,'bad_request','Enter a question between 2 and 4,000 characters.')
  const { message, history } = parsed.data
  const { data: articles, error } = await admin.from('help_center_articles').select('slug,category,title,summary,content,keywords').eq('published',true)
  if (error) throw new ApiError(503,'knowledge_unavailable','The Help Center knowledge base is temporarily unavailable.')
  const terms = new Set(message.toLowerCase().split(/[^a-z0-9@.+-]+/).filter(w=>w.length>2))
  const ranked = (articles ?? []).map(a => {
    const haystack = [a.category,a.title,a.summary,a.content,...(a.keywords ?? [])].join(' ').toLowerCase()
    let score = 0
    for (const term of terms) if (haystack.includes(term)) score += a.title.toLowerCase().includes(term) ? 4 : a.keywords?.some((k:string)=>k.toLowerCase()===term) ? 3 : 1
    return { article:a, score }
  }).sort((a,b)=>b.score-a.score).slice(0,5).filter(x=>x.score>0)
  const knowledge = ranked.map(x=>`[${x.article.category}] ${x.article.title}\n${x.article.summary}\n${x.article.content}`).join('\n\n')
  const system = `You are KikiChat Help Assistant, the official support guide for the KikiChat social platform. Answer clearly, kindly, and in the same language as the user's latest message (including Kinyarwanda when used). Use only the verified KikiChat help knowledge supplied below for claims about exact product behavior. If the supplied knowledge does not answer the question, say you are not certain and guide the user to submit a support ticket; do not invent menu names, policies, fees, or technical capabilities. For suspected hacked accounts, prioritize safety: tell the user to secure their email, change their password through official recovery if possible, sign out unknown sessions if that control exists, and submit an urgent Security ticket. NEVER ask for passwords, OTPs, backup/recovery codes, full card numbers, PINs, or secret keys. Do not claim to recover accounts, reverse payments, ban users, or change account settings yourself. You may explain how to use the official support process. Keep steps numbered when useful.\n\nVERIFIED KIKICHAT KNOWLEDGE:\n${knowledge || 'No directly matching article was found. Do not guess about product details.'}`
  const messages = [{role:'system',content:system},...cleanHistory(history),{role:'user',content:message}]
  let response: Response
  try {
    response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method:'POST',
      headers:{Authorization:`Bearer ${process.env.NVIDIA_API_KEY}`,'Content-Type':'application/json',Accept:'application/json'},
      body:JSON.stringify({model:process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b',messages,temperature:0.35,top_p:0.9,max_tokens:1200,stream:false,chat_template_kwargs:{enable_thinking:false}}),
      signal:AbortSignal.timeout(35000),
    })
  } catch (error) {
    console.error('NVIDIA Help Center request failed:', error instanceof Error ? error.name : 'unknown')
    throw new ApiError(503,'ai_unavailable','The AI assistant could not connect just now. Please try again or submit a support ticket.')
  }
  if (!response.ok) {
    const details = await response.text().catch(()=> '')
    console.error('NVIDIA Help Center returned:',response.status,details.slice(0,500))
    throw new ApiError(503,'ai_unavailable',response.status===401?'The NVIDIA API key was rejected. Please contact the site administrator.':'The AI assistant is temporarily busy. Please try again or submit a support ticket.')
  }
  const payload = await response.json() as {choices?:Array<{message?:{content?:string}}>}
  const answer = payload.choices?.[0]?.message?.content?.trim()
  if (!answer) throw new ApiError(503,'empty_ai_response','The AI assistant did not return an answer. Please try again.')
  res.json({answer,model:process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b',sources:ranked.map(x=>({title:x.article.title,category:x.article.category,slug:x.article.slug}))})
})
helpRouter.get('/tickets', async (req,res) => {
  const result = check(await admin.from('help_support_tickets').select('id,subject,category,priority,status,description,created_at,updated_at,last_reply_at').eq('user_id',me(req as unknown as AuthedRequest)).order('updated_at',{ascending:false}).limit(50))
  res.json({tickets:result.data ?? []})
})
helpRouter.post('/tickets', ticketLimiter, async (req,res) => {
  const parsed = ticketInput.safeParse(req.body)
  if (!parsed.success) throw new ApiError(400,'bad_request','Check the subject and description. The subject needs 5–140 characters and the description 20–6,000 characters.')
  const input = parsed.data
  const result = check(await admin.from('help_support_tickets').insert({user_id:me(req as unknown as AuthedRequest),...input}).select('id,subject,category,priority,status,created_at').single())
  res.status(201).json({ticket:result.data})
})
helpRouter.get('/tickets/:id/messages', async (req,res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  if (!id.success) throw new ApiError(400,'bad_request','Invalid ticket.')
  const ticket = check(await admin.from('help_support_tickets').select('id,user_id').eq('id',id.data).maybeSingle()).data
  if (!ticket) throw new ApiError(404,'not_found','Ticket not found.')
  const adminUser = await isAdmin(me(req as unknown as AuthedRequest))
  if (ticket.user_id !== me(req as unknown as AuthedRequest) && !adminUser) throw new ApiError(403,'forbidden','You cannot access this ticket.')
  const messages = check(await admin.from('help_support_messages').select('id,sender_id,sender_role,body,created_at').eq('ticket_id',id.data).order('created_at')).data
  res.json({messages:messages ?? []})
})
helpRouter.post('/tickets/:id/messages', async (req,res) => {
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
helpRouter.get('/admin/tickets', async (req,res) => {
  await requireAdmin(req as unknown as AuthedRequest)
  const status = typeof req.query.status==='string' ? req.query.status : 'all'
  let query = admin.from('help_support_tickets').select('id,user_id,subject,category,priority,status,description,created_at,updated_at,last_reply_at').order('updated_at',{ascending:false}).limit(200)
  if (status !== 'all') query = query.eq('status',status)
  const result = check(await query)
  res.json({tickets:result.data ?? []})
})
helpRouter.patch('/admin/tickets/:id', async (req,res) => {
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
helpRouter.post('/admin/tickets/:id/reply', async (req,res) => {
  await requireAdmin(req as unknown as AuthedRequest)
  const id=z.string().uuid().safeParse(req.params.id)
  const parsed=messageInput.safeParse(req.body)
  if(!id.success||!parsed.success) throw new ApiError(400,'bad_request','Enter a valid reply.')
  const ticket=check(await admin.from('help_support_tickets').select('id,status').eq('id',id.data).maybeSingle()).data
  if(!ticket) throw new ApiError(404,'not_found','Ticket not found.')
  const result=check(await admin.from('help_support_messages').insert({ticket_id:id.data,sender_id:me(req as unknown as AuthedRequest),sender_role:'admin',body:parsed.data.body}).select().single())
  await admin.from('help_support_tickets').update({status:'waiting_user',updated_at:new Date().toISOString(),last_reply_at:new Date().toISOString(),assigned_admin:me(req as unknown as AuthedRequest)}).eq('id',id.data)
  res.status(201).json({message:result.data})
})
