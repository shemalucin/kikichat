import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { admin } from '../lib/supabase.js'

export const aiRouter = Router()
const bodySchema = z.object({ message: z.string().trim().min(1).max(4000) })
const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash'
const geminiKey = process.env.GEMINI_API_KEY
const extract = (data: any) => data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('').trim() || ''
aiRouter.use(requireAuth)

aiRouter.get('/companion', async (req, res) => {
 const user = (req as AuthedRequest).user
 const [c,h] = await Promise.all([admin.from('user_ai_companions').select('user_id,ai_name,avatar_url,avatar_preset,created_at').eq('user_id',user.id).maybeSingle(),admin.from('ai_companion_messages').select('id,role,content,created_at').eq('user_id',user.id).order('created_at').limit(100)])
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
aiRouter.post('/companion',async(req,res)=>{
 const user=(req as AuthedRequest).user, parsed=bodySchema.safeParse(req.body)
 if(!parsed.success)return res.status(400).json({message:'Write a message of up to 4,000 characters.'})
 if(!geminiKey)return res.status(503).json({message:'Your AI companion is not configured yet.'})
 const [profile,companion,recent]=await Promise.all([admin.from('profiles').select('account_status').eq('id',user.id).maybeSingle(),admin.from('user_ai_companions').select('ai_name').eq('user_id',user.id).maybeSingle(),admin.from('ai_companion_messages').select('role,content').eq('user_id',user.id).order('created_at',{ascending:false}).limit(20)])
 if(profile.data?.account_status&&profile.data.account_status!=='active')return res.status(403).json({message:'Your account is temporarily restricted.'})
 if(!companion.data)return res.status(409).json({message:'Create your AI companion first.'})
 if(recent.error)return res.status(503).json({message:'Could not load your recent conversation.'})
 const contents=(recent.data||[]).reverse().map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]}))
 contents.push({role:'user',parts:[{text:parsed.data.message}]})
 try{
  const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':geminiKey},body:JSON.stringify({system_instruction:{parts:[{text:'You are '+companion.data.ai_name+', a friendly personal companion in KikiChat. Be warm, helpful, concise and respectful. Reply in the language the user uses; support English and Kinyarwanda. Never claim to be human. Do not encourage harm, exploitation, harassment or sexual content involving minors.'}]},contents,generationConfig:{temperature:0.75,maxOutputTokens:700}}),signal:AbortSignal.timeout(20000)})
  if(!response.ok)throw new Error('provider')
  const answer=extract(await response.json());if(!answer)throw new Error('empty')
  const saved=await admin.from('ai_companion_messages').insert([{user_id:user.id,role:'user',content:parsed.data.message},{user_id:user.id,role:'assistant',content:answer}]).select('id,role,content,created_at')
  if(saved.error||!saved.data)return res.status(503).json({message:'Your reply was generated but could not be saved. Please retry.'})
  res.json({messages:saved.data})
 }catch{return res.status(502).json({message:'Your AI is taking longer than usual. Please try again.'})}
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
 if(status==='banned_forever'){
  const authResult=await admin.auth.admin.updateUserById(userId,{ban_duration:'876000h'})
  if(authResult.error)return res.status(503).json({message:'Could not apply the account ban.'})
 }
 const update=await admin.from('profiles').update({account_status:status,warning_count:status==='active'?0:3,suspended_until:null,moderation_note:parsed.data.note}).eq('id',userId)
 if(update.error)return res.status(503).json({message:'Could not update the account review status.'})
 await admin.from('user_violations').update({review_status:parsed.data.decision==='restore'?'dismissed':'confirmed',reviewed_at:new Date().toISOString(),reviewed_by:(req as unknown as AuthedRequest).user.id,review_note:parsed.data.note}).eq('user_id',userId)
 await admin.from('moderation_logs').insert({user_id:userId,event_type:'account_review',decision:status,details:{note:parsed.data.note,reviewer:(req as unknown as AuthedRequest).user.id}})
 res.json({status})
})
