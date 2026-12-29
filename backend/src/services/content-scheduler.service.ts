import { admin } from '../lib/supabase.js'

type DueDraft={id:string;user_id:string;caption:string}
let running=false

export async function publishScheduledDrafts(){
  if(running)return
  running=true
  try{
    const {data,error}=await admin.rpc('claim_due_content_drafts')
    if(error)throw error
    for(const draft of (data??[]) as DueDraft[]){
      try{
        const existing=await admin.from('posts').select('id').eq('draft_id',draft.id).maybeSingle()
        if(existing.error)throw existing.error
        let postId=existing.data?.id
        if(!postId){
          const created=await admin.from('posts').insert({
            draft_id:draft.id,user_id:draft.user_id,caption:draft.caption,media_type:'text',moderation_status:'approved'
          }).select('id').single()
          if(created.error)throw created.error
          postId=created.data.id
        }
        const saved=await admin.from('content_drafts').update({
          status:'published',published_post_id:postId,last_error:null,updated_at:new Date().toISOString()
        }).eq('id',draft.id)
        if(saved.error)throw saved.error
      }catch(error){
        const message=error instanceof Error?error.message:'Unknown publishing error'
        await admin.from('content_drafts').update({
          status:'failed',last_error:message.slice(0,500),updated_at:new Date().toISOString()
        }).eq('id',draft.id)
        console.error('Scheduled draft failed:',draft.id,message)
      }
    }
  }catch(error){
    console.error('Scheduled content worker failed:',error)
  }finally{running=false}
}
