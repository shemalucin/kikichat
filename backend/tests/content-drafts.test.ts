import { describe, expect, test } from 'bun:test'
import { validateDraft, validateSchedule, type DraftInput } from '../src/lib/content-drafts'
const base:DraftInput={targetType:'post',mediaType:'text',caption:'Hello world'}
describe('draft content rules',()=>{
 test('image drafts need media',()=>{expect(()=>validateDraft({...base,mediaType:'image'})).toThrow();expect(()=>validateDraft({...base,mediaType:'image',mediaUrl:'https://example.com/photo.jpg'})).not.toThrow()})
 test('video drafts need a video URL',()=>{expect(()=>validateDraft({...base,mediaType:'video'})).toThrow();expect(()=>validateDraft({...base,mediaType:'video',mediaUrl:'https://example.com/video.mp4'})).not.toThrow()})
 test('stories contain one image or video, not a post gallery',()=>{expect(()=>validateDraft({...base,targetType:'story',mediaType:'image',mediaUrl:'https://example.com/photo.jpg'})).not.toThrow();expect(()=>validateDraft({...base,targetType:'story',mediaType:'image',mediaUrls:['a','b']})).toThrow()})
 test('voice is story-only',()=>{expect(()=>validateDraft({...base,mediaType:'voice',mediaUrl:'https://example.com/voice.webm'})).toThrow();expect(()=>validateDraft({...base,targetType:'story',mediaType:'voice',musicData:{id:'track'}})).not.toThrow()})
 test('empty text is rejected unless a story has stickers',()=>{expect(()=>validateDraft({...base,caption:''})).toThrow();expect(()=>validateDraft({...base,targetType:'story',caption:'',stickerData:[{text:'hello'}]})).not.toThrow()})
 test('links require a URL and cannot be stories',()=>{expect(()=>validateDraft({...base,mediaType:'link'})).toThrow();expect(()=>validateDraft({...base,targetType:'story',mediaType:'link',externalUrl:'https://example.com'})).toThrow()})
})

test("scheduling uses UTC instants and rejects past or equal times",()=>{const now=Date.parse("2027-01-01T10:00:00Z");expect(()=>validateSchedule("2027-01-01T12:00:00+02:00",now)).toThrow();expect(()=>validateSchedule("2027-01-01T09:59:59Z",now)).toThrow();expect(()=>validateSchedule("2027-01-01T12:00:01+02:00",now)).not.toThrow();expect(()=>validateSchedule(null,now)).not.toThrow()})
