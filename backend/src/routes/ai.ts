import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { admin } from '../lib/supabase.js'
import { rateLimit } from 'express-rate-limit'

import { KNOWLEDGE, logInteraction, memoryContext, memorySettings, redact, remember } from '../services/ai.service.js'

export const aiRouter = Router()
const bodySchema = z.object({ message: z.string().trim().min(1).max(4000) })
aiRouter.use(requireAuth)
const aiRequestLimiter = rateLimit({
 windowMs: 60_000, limit: 24,
 keyGenerator: (req) => (req as AuthedRequest).user.id,
 standardHeaders: 'draft-8', legacyHeaders: false,
 message: { message: 'You are using AI very quickly. Please wait a minute and try again.' },
})
const captionLimiter = rateLimit({
 windowMs: 60_000, limit: 8,
 keyGenerator: (req) => (req as AuthedRequest).user.id,
 standardHeaders: 'draft-8', legacyHeaders: false,
 message: { message: 'You have reached the caption suggestion limit. Please wait a minute.' },
})
aiRouter.use(aiRequestLimiter)
const captionSchema = z.object({
 draft: z.string().max(2000).default(''),
 theme: z.string().max(80).default(''),
 mediaContext: z.enum(['none','photo','video','voice']).default('none')
})
aiRouter.post('/caption-suggest', captionLimiter, async (req, res) => {
 const user = (req as AuthedRequest).user
 const parsed = captionSchema.safeParse(req.body)
 if (!parsed.success) return res.status(400).json({ message: 'Please shorten your caption and try again.' })
 const key = process.env.GEMINI_API_KEY?.trim()
 if (!key) return res.status(503).json({ message: 'AI suggestions are temporarily unavailable. You can keep writing your caption.' })
 const { draft, theme, mediaContext } = parsed.data
 const prompt = 'Create 4 distinct social-media caption options for KikiChat. Return ONLY valid JSON: {"options":[{"tone":"Short","caption":"...","hashtags":["#tag"]}]}. Include exactly 4 options with tones Short, Hype, Reflective, Playful. Captions must be concise, natural, appropriate for a general audience, and in the same language as the draft when possible. Add 3-6 relevant hashtags per option. Never invent personal facts. Do not include markdown. User draft: '+(draft || '(No draft yet; suggest captions from the limited context.)')+'\nSelected visual theme: '+(theme || 'unspecified')+'\nMedia type: '+mediaContext+'. Do not infer image contents; media type is the only media context provided.'
 try {
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash'
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent?key='+encodeURIComponent(key), {
   method:'POST', headers:{'Content-Type':'application/json'},
   body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{temperature:0.85,maxOutputTokens:1200,responseMimeType:'application/json'}}),
   signal:AbortSignal.timeout(20000)
  })
  if (!response.ok) throw new Error('Gemini request failed ('+response.status+')')
  const payload:any = await response.json()
  const raw = payload.candidates?.[0]?.content?.parts?.map((part:any)=>part.text||'').join('') || ''
  const result = JSON.parse(raw.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))
  const options = Array.isArray(result.options) ? result.options.slice(0,5).map((item:any)=>({
   tone: String(item.tone||'Idea').slice(0,24),
   caption: String(item.caption||'').trim().slice(0,500),
   hashtags: Array.isArray(item.hashtags) ? item.hashtags.slice(0,6).map((tag:any)=>{const clean=String(tag).replace(/[^\p{L}\p{N}_#]/gu,'');return clean.startsWith('#')?clean:'#'+clean}).filter((tag:string)=>tag.length>1) : []
  })).filter((item:any)=>item.caption) : []
  if(options.length<3) throw new Error('Not enough suggestions')
  res.set('Cache-Control','no-store').json({options})
 } catch(error) {
  console.error('Caption suggestion failed:', error)
  res.status(502).json({message:'Could not generate caption ideas right now. Please try again.'})
 }
})


aiRouter.get('/companion', async (req, res) => {
 const user = (req as AuthedRequest).user
 const [c,h] = await Promise.all([
  admin.from('user_ai_companions').select('user_id,ai_name,avatar_url,avatar_preset,created_at').eq('user_id',user.id).maybeSingle(),
  admin.from('ai_companion_messages').select('id,role,content,created_at').eq('user_id',user.id).order('created_at').limit(100)
 ])
 if(c.error||h.error)return res.status(503).json({message:'Your AI companion is temporarily unavailable.'})
 res.json({companion:c.data,messages:h.data||[]})
})
aiRouter.put('/companion', async(req,res)=>{
 const user=(req as AuthedRequest).user
 const schema=z.object({ai_name:z.string().trim().min(1).max(32),avatar_url:z.string().max(500).nullable().optional(),avatar_preset:z.enum(['nova','orbit','pixel','aurora','luna','zen']).default('nova')})
 const parsed=schema.safeParse(req.body)
 if(!parsed.success)return res.status(400).json({message:'Choose a name between 1 and 32 characters.'})
 if(parsed.data.avatar_url && !parsed.data.avatar_url.startsWith(user.id+'/')) return res.status(400).json({message:'Choose an avatar from your own uploads.'})
 const out=await admin.from('user_ai_companions').upsert({user_id:user.id,...parsed.data,updated_at:new Date().toISOString()}).select('user_id,ai_name,avatar_url,avatar_preset').single()
 if(out.error)return res.status(503).json({message:'Could not save your AI companion. Please try again.'})
 res.json({companion:out.data})
})
aiRouter.delete('/companion',async(req,res)=>{
 const user=(req as AuthedRequest).user
 const {error}=await admin.from('ai_companion_messages').delete().eq('user_id',user.id)
 if(!error)await admin.from('user_ai_settings').update({conversation_summary:''}).eq('user_id',user.id)
 if(error)return res.status(503).json({message:'Could not start a new conversation. Please try again.'})
 res.status(204).end()
})
aiRouter.post('/companion',async(req,res)=>{
 const user=(req as AuthedRequest).user, parsed=bodySchema.safeParse(req.body)
 if(!parsed.success)return res.status(400).json({message:'Write a message of up to 4,000 characters.'})
 const geminiKey=process.env.GEMINI_API_KEY?.trim()
 if(!geminiKey)return res.status(503).json({message:'The AI assistant is temporarily unavailable. Please try again later.'})
 const [profile,companion,recent]=await Promise.all([
  admin.from('profiles').select('account_status').eq('id',user.id).maybeSingle(),
  admin.from('user_ai_companions').select('ai_name').eq('user_id',user.id).maybeSingle(),
  admin.from('ai_companion_messages').select('role,content').eq('user_id',user.id).order('created_at',{ascending:false}).limit(20)
 ])
 if(profile.data?.account_status&&profile.data.account_status!=='active')return res.status(403).json({message:'Your account is temporarily restricted.'})
 if(!companion.data)return res.status(409).json({message:'Create your AI companion first.'})
 if(recent.error)return res.status(503).json({message:'Could not load your recent conversation.'})
 const systemInstruction='You are '+companion.data.ai_name+', the personal AI assistant inside KikiChat. You are an AI; be transparent if asked. Be helpful, accurate, thoughtful and clear. Reply in the language the user writes in, including English or Kinyarwanda. Adapt the level of detail to the question, explain difficult ideas step by step, and use readable structure for longer answers. Do not invent facts, sources, or capabilities; say when you are uncertain. Users may be teenagers: do not engage in sexual content or romantic roleplay. For self-harm, abuse, or immediate danger, respond with empathy and encourage contacting a trusted person or local emergency services.'
 const history=(recent.data||[]).reverse().map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]}))
 const contents=[...history,{role:'user',parts:[{text:parsed.data.message}]}]
 let answer=''
 const started=Date.now()
 const writePiece=(piece:string)=>{if(!piece)return;if(!answer)res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'});answer+=piece;res.write(piece)}
 try{
  const model=process.env.GEMINI_MODEL?.trim()||'gemini-3.8-flash'
  const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':streamGenerateContent?alt=sse&key='+encodeURIComponent(geminiKey)
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({system_instruction:{parts:[{text:systemInstruction+' Understand typos and short messages, ask one follow-up when unclear, and do not repeat fixes that already failed.\n'+KNOWLEDGE+await memoryContext(user.id,parsed.data.message).catch(()=>'')}]},contents,generationConfig:{temperature:0.7,maxOutputTokens:2048,topP:0.92}}),signal:AbortSignal.timeout(45000)})
  if(!response.ok)throw new Error('Gemini request failed ('+response.status+')')
  if(!response.body)throw new Error('Gemini did not return a response stream')
  const reader=response.body.getReader(),decoder=new TextDecoder();let pending=''
  while(true){const {done,value}=await reader.read();if(done)break;pending+=decoder.decode(value,{stream:true});const lines=pending.split(/\r?\n/);pending=lines.pop()||'';for(const line of lines){if(!line.startsWith('data:'))continue;const raw=line.slice(5).trim();if(!raw)continue;const event=JSON.parse(raw);const piece=event.candidates?.[0]?.content?.parts?.map((p:any)=>p.text||'').join('')||'';writePiece(piece)}}
  if(!answer.trim())throw new Error('Gemini returned an empty response')
 }catch(error){console.error('Gemini companion request failed:',error);void logInteraction(user.id,'companion',false,started);if(!answer)return res.status(502).json({message:'Your AI is having trouble responding right now. Please try again in a moment.'})}

 if(!answer.trim())return res.status(502).json({message:'Your AI could not prepare a response. Please try again.'})
 const now=Date.now()
 const saved=await admin.from('ai_companion_messages').insert([
  {user_id:user.id,role:'user',content:redact(parsed.data.message),created_at:new Date(now).toISOString()},
  {user_id:user.id,role:'assistant',content:answer.slice(0,8000),created_at:new Date(now+1).toISOString()}
 ])
 if(saved.error)console.error('Could not save AI conversation:',saved.error)
 res.end()
 void logInteraction(user.id,'companion',true,started)
 void remember(user.id,parsed.data.message).catch(error=>console.error('AI memory update failed:',error))
})

aiRouter.get('/memory',async(req,res)=>{
 const user=(req as AuthedRequest).user
 const {data,error}=await admin.from('user_ai_memories').select('id,kind,content,updated_at').eq('user_id',user.id).order('updated_at',{ascending:false}).limit(100)
 if(error)return res.status(503).json({message:'Could not load your AI memory.'})
 res.set('Cache-Control','no-store').json({...await memorySettings(user.id),memories:data})
})
aiRouter.put('/memory',async(req,res)=>{
 const user=(req as AuthedRequest).user,parsed=z.object({enabled:z.boolean().optional(),style:z.enum(['short','balanced','detailed']).optional()}).safeParse(req.body)
 if(!parsed.success)return res.status(400).json({message:'Choose a valid setting.'})
 const {error}=await admin.from('user_ai_settings').upsert({user_id:user.id,...(parsed.data.enabled===undefined?{}:{memory_enabled:parsed.data.enabled}),...(parsed.data.style?{reply_style:parsed.data.style}:{}),updated_at:new Date().toISOString()})
 if(error)return res.status(503).json({message:'Could not save this setting.'})
 res.json(parsed.data)
})
aiRouter.delete('/memory{/:id}',async(req,res)=>{
 const user=(req as AuthedRequest).user,id=req.params.id
 if(id&&!z.uuid().safeParse(id).success)return res.status(400).json({message:'Unknown memory.'})
 let query=admin.from('user_ai_memories').delete().eq('user_id',user.id)
 if(id)query=query.eq('id',String(id))
 const {error}=await query
 if(!error)await admin.from('user_ai_settings').update({conversation_summary:''}).eq('user_id',user.id)
 if(error)return res.status(503).json({message:'Could not delete your AI memory.'})
 res.status(204).end()
})

aiRouter.get('/account-status',async(req,res)=>{
 const user=(req as AuthedRequest).user
 const {data,error}=await admin.from('profiles').select('account_status,warning_count,suspended_until').eq('id',user.id).single()
 if(error)return res.status(503).json({message:'Could not check account status.'})
 res.json(data)
})

const requireAdmin = (req: any, res: any, next: any) => {
 const role = req.user?.app_metadata?.role
 if (role !== 'admin' && role !== 'moderator') return res.status(403).json({ message: 'You do not have permission to review accounts.' })
 next()
}
aiRouter.get('/admin/reviews', requireAdmin, async (_req,res) => {
 const {data,error}=await admin.from('profiles').select('id,username,full_name,account_status,warning_count,suspended_until').eq('account_status','suspended_review').order('suspended_until')
 if(error)return res.status(503).json({message:'Could not load review cases.'})
 const ids=(data||[]).map(p=>p.id)
 const cases=ids.length?await admin.from('user_violations').select('*').in('user_id',ids).order('created_at',{ascending:false}):{data:[],error:null}
 if(cases.error)return res.status(503).json({message:'Could not load review history.'})
 res.json({accounts:data||[],violations:cases.data||[]})
})
aiRouter.post('/admin/reviews/:userId', requireAdmin, async(req,res) => {
 const parsed=z.object({decision:z.enum(['restore','ban_forever']),note:z.string().trim().min(5).max(1000)}).safeParse(req.body)
 if(!parsed.success)return res.status(400).json({message:'Choose a review outcome and provide a short explanation.'})
 const userId=String(req.params.userId)
 const status=parsed.data.decision==='restore'?'active':'banned_forever'
 const review=await admin.rpc('review_suspension',{p_user:userId,p_ban:status==='banned_forever',p_note:parsed.data.note})
 if(review.error)return res.status(409).json({message:'This account is not waiting for review.'})
 if(status==='banned_forever'){
  const ban=await admin.auth.admin.updateUserById(userId,{ban_duration:'876000h'})
  if(ban.error)console.error(ban.error)
 }
 await admin.from('moderation_logs').insert({user_id:userId,event_type:'account_review',decision:status,details:{note:parsed.data.note,reviewer:(req as unknown as AuthedRequest).user.id}})
 res.json({status})
})
