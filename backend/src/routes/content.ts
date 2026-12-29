import { Router, type Request } from 'express'
import { z } from 'zod'
import { admin } from '../lib/supabase.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { ApiError } from '../lib/errors.js'

export const contentRouter = Router()
contentRouter.use(requireAuth)
const draftSchema = z.object({
  caption: z.string().max(5000).default(''),
  mediaType: z.enum(['text','image','video','link']).default('text'),
  externalUrl: z.string().url().max(2048).optional().or(z.literal('')),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
})
const idSchema = z.string().uuid()
const owner = (req: Request) => (req as AuthedRequest).user.id

contentRouter.get('/drafts', async (req, res) => {
  const userId = owner(req)
  const { data, error } = await admin.from('content_drafts').select('id,caption,media_type,external_url,status,scheduled_at,published_post_id,last_error,created_at,updated_at').eq('user_id',userId).order('updated_at',{ascending:false}).limit(100)
  if(error) throw new ApiError(500,'database_error','Could not load drafts.')
  res.json({drafts:data??[]})
})
contentRouter.post('/drafts', async (req,res) => {
  const userId=owner(req), parsed=draftSchema.safeParse(req.body)
  if(!parsed.success) throw new ApiError(400,'bad_request','Invalid draft details.')
  const scheduledAt=parsed.data.scheduledAt??null
  if(scheduledAt&&new Date(scheduledAt).getTime()<=Date.now()) throw new ApiError(400,'bad_request','Choose a future publishing time.')
  if(scheduledAt&&parsed.data.mediaType!=='text') throw new ApiError(400,'bad_request','Only text drafts can be scheduled right now.')
  const {data,error}=await admin.from('content_drafts').insert({
    user_id:userId,caption:parsed.data.caption,media_type:parsed.data.mediaType,external_url:parsed.data.externalUrl||null,
    status:scheduledAt?'scheduled':'draft',scheduled_at:scheduledAt
  }).select('id,caption,media_type,external_url,status,scheduled_at,published_post_id,last_error,created_at,updated_at').single()
  if(error) throw new ApiError(500,'database_error','Could not save this draft.')
  res.status(201).json({draft:data})
})
contentRouter.patch('/drafts/:id', async (req,res) => {
  const userId=owner(req), id=idSchema.safeParse(req.params.id), parsed=draftSchema.partial().safeParse(req.body)
  if(!id.success||!parsed.success) throw new ApiError(400,'bad_request','Invalid draft update.')
  const patch:{caption?:string;media_type?:string;external_url?:string|null;scheduled_at?:string|null;status?:string;updated_at:string}={updated_at:new Date().toISOString()}
  if(parsed.data.caption!==undefined) patch.caption=parsed.data.caption
  if(parsed.data.mediaType!==undefined) patch.media_type=parsed.data.mediaType
  if(parsed.data.externalUrl!==undefined) patch.external_url=parsed.data.externalUrl||null
  if(parsed.data.scheduledAt!==undefined){
    if(parsed.data.scheduledAt&&new Date(parsed.data.scheduledAt).getTime()<=Date.now()) throw new ApiError(400,'bad_request','Choose a future publishing time.')
    if(parsed.data.scheduledAt&&(parsed.data.mediaType??'text')!=='text') throw new ApiError(400,'bad_request','Only text drafts can be scheduled right now.')
    patch.scheduled_at=parsed.data.scheduledAt
    patch.status=parsed.data.scheduledAt?'scheduled':'draft'
  }
  const {data,error}=await admin.from('content_drafts').update(patch).eq('id',id.data).eq('user_id',userId).in('status',['draft','scheduled','failed']).select('id,caption,media_type,external_url,status,scheduled_at,published_post_id,last_error,created_at,updated_at').maybeSingle()
  if(error) throw new ApiError(500,'database_error','Could not update this draft.')
  if(!data) throw new ApiError(404,'not_found','Draft not found.')
  res.json({draft:data})
})
contentRouter.delete('/drafts/:id', async (req,res) => {
  const userId=owner(req), id=idSchema.safeParse(req.params.id)
  if(!id.success) throw new ApiError(400,'bad_request','Invalid draft id.')
  const {data,error}=await admin.from('content_drafts').delete().eq('id',id.data).eq('user_id',userId).select('id').maybeSingle()
  if(error) throw new ApiError(500,'database_error','Could not delete this draft.')
  if(!data) throw new ApiError(404,'not_found','Draft not found.')
  res.json({ok:true})
})
