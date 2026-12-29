import { admin } from '../lib/supabase.js'

type DueDraft={
  id:string;user_id:string;caption:string;media_type:'text'|'image'|'video'|'link'|'voice'
  target_type:'post'|'story';media_url:string|null;media_urls:string[]|null
  external_url:string|null;background_style:string|null;audience:'followers'|'close_friends';wallpaper_id:string;music_data:unknown;sticker_data:unknown
}
let running=false

export async function publishScheduledDrafts(){
  if(running)return
  running=true
  try{
    const {data,error}=await admin.rpc('claim_due_content_drafts')
    if(error)throw error
    for(const draft of (data??[]) as DueDraft[]){
      try{
        if(draft.target_type==='story'){
          const existing=await admin.from('stories').select('id').eq('draft_id',draft.id).maybeSingle()
          if(existing.error)throw existing.error
          let storyId=existing.data?.id
          if(!storyId){
            const created=await admin.from('stories').insert({
              draft_id:draft.id,user_id:draft.user_id,media_type:draft.media_type,
              media_url:draft.media_url,caption:draft.caption,background_style:draft.background_style??'cyber_dark',
              music_data:draft.music_data,sticker_data:draft.sticker_data,audience:draft.audience,expires_at:new Date(Date.now()+24*60*60*1000).toISOString(),
            }).select('id').single()
            if(created.error)throw created.error
            storyId=created.data.id
          }
          const saved=await admin.from('content_drafts').update({
            status:'published',published_story_id:storyId,last_error:null,updated_at:new Date().toISOString()
          }).eq('id',draft.id)
          if(saved.error)throw saved.error
        }else{
          const existing=await admin.from('posts').select('id').eq('draft_id',draft.id).maybeSingle()
          if(existing.error)throw existing.error
          let postId=existing.data?.id
          if(!postId){
            const created=await admin.from('posts').insert({
              draft_id:draft.id,user_id:draft.user_id,caption:draft.caption,media_type:draft.media_type,
              media_url:draft.media_url,media_urls:draft.media_urls,external_url:draft.external_url,wallpaper_id:draft.wallpaper_id,
            }).select('id').single()
            if(created.error)throw created.error
            postId=created.data.id
          }
          const saved=await admin.from('content_drafts').update({
            status:'published',published_post_id:postId,last_error:null,updated_at:new Date().toISOString()
          }).eq('id',draft.id)
          if(saved.error)throw saved.error
        }
      }catch(error){
        const message=error instanceof Error?error.message:'Unknown publishing error'
        await admin.from('content_drafts').update({
          status:'failed',last_error:message.slice(0,500),updated_at:new Date().toISOString()
        }).eq('id',draft.id)
        console.error('Scheduled content draft failed:',draft.id,message)
      }
    }
  }catch(error){
    console.error('Scheduled content worker failed:',error)
  }finally{running=false}
}
