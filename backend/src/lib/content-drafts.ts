import { ApiError } from './errors.js'
export type DraftInput={targetType:'post'|'story';mediaType:'text'|'image'|'video'|'link'|'voice';caption:string;mediaUrl?:string|null;mediaUrls?:string[];musicData?:unknown;stickerData?:unknown;externalUrl?:string}
export function validateDraft(input: DraftInput) {
  if (input.targetType === 'story' && input.mediaType === 'link') {
    throw new ApiError(400,'bad_request','Stories support text, image or video media.')
  }
  if (input.targetType === 'post' && input.mediaType === 'voice') throw new ApiError(400,'bad_request','Voice notes can only be saved as stories.')
  if (input.mediaType === 'image' && !(input.mediaUrl || input.mediaUrls?.length)) {
    throw new ApiError(400,'bad_request','Choose at least one image before saving this draft.')
  }
  if (input.mediaType === 'video' && !input.mediaUrl) {
    throw new ApiError(400,'bad_request','Choose a video before saving this draft.')
  }
  if (input.mediaType === 'voice' && !input.mediaUrl && !input.musicData) throw new ApiError(400,'bad_request','Add a voice recording or music track before saving this story.')
  if (input.mediaType === 'link' && !input.externalUrl?.trim()) throw new ApiError(400,'bad_request','Add a valid web link before saving this draft.')
  if (input.mediaType === 'text' && !input.caption.trim() && !(input.targetType === 'story' && Array.isArray(input.stickerData) && input.stickerData.length > 0)) {
    throw new ApiError(400,'bad_request','Write something before saving this draft.')
  }
  if (input.targetType === 'story' && input.mediaUrls?.length) {
    throw new ApiError(400,'bad_request','A story can contain one image or video.')
  }
}

export function validateSchedule(value:string|null|undefined,now=Date.now()) {
 if(value && (!Number.isFinite(Date.parse(value)) || Date.parse(value)<=now))throw new ApiError(400,'bad_request','Choose a future publishing time.')
}
