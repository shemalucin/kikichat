import { AiAssist } from './AiAssist'
import { prepareUpload } from '../lib/media'
import { API_URL } from '../config'
import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Cloud, Image as ImageIcon, Link2, Plus, Upload, Video, X } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { notifyChange, safeUrl, videoThumbnail } from './data'
import { PhotoStudio, type PhotoEdits } from '../editor/PhotoStudio'
import { VideoStudio } from '../editor/VideoStudio'
import type { SavedVideo } from '../editor/videoModel'
import { NewPostAudio } from './NewPostAudio'
import type { AudioSelection } from './NewPostAudio'
import { go } from './route'
import { WallpaperStrip } from './wallpaperLibrary'

type Kind = 'video' | 'image' | 'link'

const MAX_IMAGES = 10
// The types the post-media storage bucket accepts.
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v', 'video/3gpp', 'video/x-msvideo', 'video/mpeg', 'video/ogg', 'video/x-matroska']
const extensionOf = (file: File, fallback: string) => file.name.match(/\.([a-z0-9]{2,8})$/i)?.[1]?.toLowerCase() || fallback

/** `original` is the untouched upload, so that editing again starts from full quality. */
type Picked = { id: string; file: File; url: string; original?: { file: File; url: string } }

const source = (item: Picked) => item.original ?? item
const release = (item: Picked) => { URL.revokeObjectURL(item.url); if (item.original) URL.revokeObjectURL(item.original.url) }

export function CreatePost({ me, initial }: { me: string; initial: string }) {
  const [tab, setTab] = useState<Kind>(initial === 'image' || initial === 'link' ? initial : 'video')
  /** The chosen video, or the chosen photos in posting order. */
  const [picked, setPicked] = useState<Picked[]>([])
  const [editorOpen, setEditorOpen] = useState(false)
  const [imagesEdited, setImagesEdited] = useState(false)
  const [audioStep, setAudioStep] = useState(false)
  const [dragging, setDragging] = useState<number | null>(null)
  const [externalUrl, setExternalUrl] = useState('')
  const [caption, setCaption] = useState('')
  const [wallpaper, setWallpaper] = useState('black')
  const [publishing, setPublishing] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [driveConnected, setDriveConnected] = useState<boolean | null>(null)
  const [drivePromptOpen, setDrivePromptOpen] = useState(false)
  const [driveBusy, setDriveBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const toast = useToast()

  useEffect(() => {
    let live = true
    void (async () => {
      const { data } = await supabase.auth.getSession()
      if (!data.session) throw new Error('Please sign in again.')
      const response = await fetch(API_URL + '/api/drive/google/status', {
        headers: { Authorization: 'Bearer ' + data.session.access_token },
      })
      const result = await response.json().catch(() => null)
      const connected = response.ok && Boolean(result?.connected)
      if (!live) return
      setDriveConnected(connected)
      setDrivePromptOpen(!connected)
    })().catch(() => {
      if (live) { setDriveConnected(false); setDrivePromptOpen(true) }
    })
    return () => { live = false }
  }, [me])

  const connectGoogleDrive = async () => {
    setDriveBusy(true)
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session) throw new Error('Please sign in again.')
      const response = await fetch(API_URL + '/api/drive/google/connect', {
        headers: { Authorization: 'Bearer ' + data.session.access_token },
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.url) throw new Error(result?.error?.message || 'Could not start Google Drive connection.')
      window.location.assign(result.url)
    } catch (caught) {
      setDriveBusy(false)
      setError((caught as Error).message || 'Could not connect Google Drive.')
    }
  }

  const requireDriveForMedia = () => {
    if (driveConnected === true) return true
    setDrivePromptOpen(true)
    return false
  }

  // Free the preview addresses when leaving the page.
  const latest = useRef(picked)
  useEffect(() => { latest.current = picked }, [picked])
  useEffect(() => () => { latest.current.forEach(release) }, [])

  const [photoEdits, setPhotoEdits] = useState<PhotoEdits>({})
  const [videoProject, setVideoProject] = useState<SavedVideo>()
  const [videoOpen, setVideoOpen] = useState(false)
  const clear = () => { picked.forEach(release); setPicked([]); setPhotoEdits({}); setVideoProject(undefined) }

  const switchTab = (next: Kind) => { if (publishing || next === tab) return; setTab(next); clear(); setImagesEdited(false); setAudioStep(false); setEditorOpen(false); setExternalUrl(''); setError('') }

  const pick = (file: File): Picked => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) })

  const selectFiles = (selected: File[]) => {
    if (publishing || !selected.length) return
    if (!requireDriveForMedia()) return
    if (tab === 'video') {
      const video = selected[0]
      const extensionSupported = /\.(mp4|m4v|mov|webm|3gp|avi|mpeg|mpg|ogv|mkv)$/i.test(video.name)
      if (!(VIDEO_TYPES.includes(video.type) || extensionSupported) || video.size > 100 * 1024 * 1024) return setError('Choose a supported video up to 100 MB (MP4, MOV, WebM, 3GP, AVI or MKV).')
      clear()
      setPicked([pick(video)])
      return setError('')
    }
    const valid = selected.filter(file => IMAGE_TYPES.includes(file.type) && file.size <= 5 * 1024 * 1024)
    const room = MAX_IMAGES - picked.length
    const added = valid.slice(0, room).map(pick)
    setPicked([...picked, ...added])
    if (added.length) {
      setImagesEdited(false)
      setEditorOpen(true)
    }
    const problems: string[] = []
    const invalid = selected.length - valid.length
    if (invalid) problems.push(`${invalid} file${invalid === 1 ? ' was' : 's were'} skipped: use PNG, JPG, WebP or GIF up to 5 MB each.`)
    if (valid.length > room) problems.push(`A post can have up to ${MAX_IMAGES} photos.`)
    setError(problems.join(' '))
  }

  const removeImage = (index: number) => {
    release(picked[index])
    setPicked(picked.filter((_, i) => i !== index))
    if (picked.length === 1) setImagesEdited(false)
    setError('')
  }

  const moveImage = (from: number, to: number) => {
    if (to < 0 || to >= picked.length || from === to) return
    const next = [...picked]
    next.splice(to, 0, ...next.splice(from, 1))
    setPicked(next)
  }

  /** The editor's result for one item, keeping hold of the original upload. */
  const edited = (item: Picked, file: File): Picked => {
    const original = source(item)
    if (item.original) URL.revokeObjectURL(item.url)
    return file === original.file ? { id: item.id, ...original } : { id: item.id, file, url: URL.createObjectURL(file), original: { file: original.file, url: original.url } }
  }

  const acceptEditedPhotos = (files: File[], edits: PhotoEdits) => {
    setPicked(files.map((file, index) => edited(picked[index], file)))
    setPhotoEdits(edits)
    setImagesEdited(true)
    setAudioStep(true)
    setEditorOpen(false)
  }

  const upload = async (path: string, body: Blob) => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) throw new Error('Please sign in again.')
    const form = new FormData()
    const filename = path.split('/').pop() || 'kikichat-media'
    form.append('file', body, filename)
    const response = await fetch(API_URL + '/api/drive/google/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + data.session.access_token },
      body: form,
    })
    const result = await response.json().catch(() => null)
    if (!response.ok || !result?.url) {
      if (response.status === 409) throw new Error('Connect your Google Drive in Settings before uploading media.')
      throw new Error(result?.error?.message || result?.message || 'Google Drive upload failed. Please try again.')
    }
    return new URL(result.url, API_URL).toString()
  }

  const removeUploads = async (urls: string[]) => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    await Promise.all(urls.map(url => {
      const id = new URL(url).pathname.split('/').pop()
      return id ? fetch(API_URL + '/api/drive/google/media/' + encodeURIComponent(id), {
        method: 'DELETE', headers: { Authorization: 'Bearer ' + data.session!.access_token },
      }).catch(() => undefined) : Promise.resolve()
    }))
  }

  const saveDraft = async () => {
    setError('')
    if (picked.length && !requireDriveForMedia()) return
    setPublishing(true);setProgress('Preparing your draft…')
    const uploaded:string[]=[]
    try{
      const urls:string[]=[]
      for(const {file} of picked){
        const prepared=await prepareUpload(file)
        const name=`${me}/drafts/${crypto.randomUUID()}.${extensionOf(prepared,tab==='video'?'mp4':'jpg')}`
        const url=await upload(name,prepared);uploaded.push(url);urls.push(url)
      }
      const {data}=await supabase.auth.getSession()
      if(!data.session)throw new Error('Please sign in again.')
      const link=tab==='link'?safeUrl(externalUrl):null
      if(tab==='link'&&!link)throw new Error('Paste a valid https:// link before saving.')
      setProgress('Saving your draft…')
      const response=await fetch(API_URL+'/api/content/drafts',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify({
        caption:caption.trim(),mediaType:tab,targetType:'post',mediaUrl:urls[0]??null,mediaUrls:urls.length>1?urls:[],
        externalUrl:link?.href??'',wallpaperId:wallpaper,
      })})
      const body=await response.json().catch(()=>null)
      if(!response.ok)throw new Error(body?.error?.message||'Could not save this draft.')
      toast('success','Your edited post is saved in Drafts.')
      go('drafts')
    }catch(e){
      if(uploaded.length)void removeUploads(uploaded)
      setError((e as Error).message||'Could not save draft.')
    }finally{setPublishing(false);setProgress('')}
  }

  const publish = async (audio?: AudioSelection | null) => {
    setError('')
    if ((picked.length || audio?.file) && !requireDriveForMedia()) return
    if (tab !== 'link' && !picked.length) return setError(`Choose ${tab === 'video' ? 'a video' : 'an image'} to publish.`)
    const link = tab === 'link' ? safeUrl(externalUrl) : null
    if (tab === 'link' && !link) return setError('Paste a full web address that starts with https://')
    setPublishing(true)
    const uploaded: string[] = []
    try {
      const urls: string[] = []
      let thumbnailUrl: string | null = null
      for (const [i, { file }] of picked.entries()) {
        if (picked.length > 1) setProgress(`Uploading ${i + 1} of ${picked.length}…`)
        const prepared = await prepareUpload(file)
        const name = `${me}/${crypto.randomUUID()}`
        const fallbackExt = tab === 'video' ? 'mp4' : 'jpg'
        const path = `${name}.${extensionOf(prepared, fallbackExt)}`
        const publicUrl = await upload(path, prepared)
        uploaded.push(publicUrl)
        urls.push(publicUrl)
        if (tab === 'video') {
          // A thumbnail is an enhancement, never a reason to lose the post.
          try {
            const frame = await videoThumbnail(prepared)
            if (frame) {
              const thumbPath = `${name}-thumb.jpg`
              const uploadedThumbnail = await upload(thumbPath, frame)
              thumbnailUrl = uploadedThumbnail
              uploaded.push(uploadedThumbnail)
            }
          } catch { thumbnailUrl = null }
        }
      }
      // An uploaded song is stored as the trimmed clip only.
      let audioUrl = audio?.track.previewUrl
      if (audio?.file) {
        setProgress('Uploading your song…')
        const path = `${me}/${crypto.randomUUID()}.wav`
        audioUrl = await upload(path, audio.file)
        uploaded.push(audioUrl!)
      }
      setProgress('')

      const { error: postError } = await supabase.from('posts').insert({
        user_id: me,
        caption: caption.trim(),
        media_url: urls[0] ?? null,
        thumbnail_url: thumbnailUrl,
        media_type: tab,
        wallpaper_id: wallpaper,
        external_url: link?.href ?? null,
        ...(audio ? {
          audio_track_id: audio.track.id,
          audio_title: audio.track.title,
          audio_artist: audio.track.artist,
          audio_artwork_url: audio.track.artworkUrl,
          audio_stream_url: audioUrl,
          audio_clip_start_time: Math.round(audio.start * 10) / 10,
          audio_clip_duration: Math.max(1, Math.min(60, Math.round(audio.duration))),
        } : {}),
        // Sent only when needed, so other posts work even before the multi-image migration is run.
        ...(urls.length > 1 ? { media_urls: urls } : {}),
      })
      if (postError) {
        if (postError.code === '42501' || /row-level security|account_not_active/i.test(postError.message)) {
          throw new Error('Your account cannot publish right now. Please check your account status or sign in again.')
        }
        if (postError.code === 'PGRST204' && postError.message.includes('media_urls')) {
          throw new Error('Posts with several photos need the latest database migration.')
        }
        if (postError.code === 'PGRST204' && /audio_(track_id|title|artist|artwork_url|stream_url|clip_start_time|clip_duration)/.test(postError.message)) {
          throw new Error('Music columns are missing from the database. Apply backend/supabase/migrations/20270104000000_post_audio.sql in Supabase, then try again.')
        }
        throw postError
      }

      toast('success', 'Post published.')
      notifyChange()
      go('home')
    } catch (caught) {
      // Don't leave files behind for a post that was never created.
      if (uploaded.length) void removeUploads(uploaded)
      setError((caught as { message?: string }).message || 'Could not publish post. Please check your connection and try again.')
    } finally {
      setPublishing(false)
      setProgress('')
    }
  }

  return (
    <div className="page narrow">
      {videoOpen && picked[0] && <VideoStudio source={source(picked[0]).file} saved={videoProject} onClose={() => setVideoOpen(false)}
        onDone={(file, project) => { setPicked([edited(picked[0], file)]); setVideoProject(project); setVideoOpen(false); setError('') }} />}
      {editorOpen && picked.length > 0 && <PhotoStudio photos={picked.map(item => ({ id: item.id, ...source(item) }))} edits={photoEdits} onBack={() => setEditorOpen(false)} onDone={acceptEditedPhotos} />}
      {tab === 'image' && imagesEdited && audioStep ? (
        <div className="create-audio-step">
          <button type="button" className="secondary-button" disabled={publishing} onClick={() => void saveDraft()}>Save edited post to Drafts</button>
          <WallpaperStrip selected={wallpaper} onSelect={setWallpaper as (id: import("./wallpaperLibrary").WallpaperId) => void} />
          <NewPostAudio photos={picked} caption={caption} onCaptionChange={setCaption} onBack={() => setEditorOpen(true)}
            onShare={audio => publish(audio)} sharing={publishing} progress={progress} shareError={error} />
        </div>
      ) : (
      <section className={"card create-card wallpaper-surface wp-" + wallpaper}>
        <header><strong>Create Post</strong><button className="icon-button" aria-label="Close" onClick={() => go('home')}><X size={19} /></button></header>
        <div className="create-tabs">
          {([['video', 'Video', Video], ['image', 'Image', ImageIcon], ['link', 'Link', Link2]] as const).map(([kind, label, Icon]) => (
            <button key={kind} className={tab === kind ? 'active' : ''} onClick={() => switchTab(kind)}><Icon size={17} /> {label}</button>
          ))}
        </div>
        {tab === 'link' ? (
          <input className="field" type="url" aria-label="Link" value={externalUrl} onChange={(event) => setExternalUrl(event.target.value)} placeholder="Paste a YouTube, Vimeo or web link" />
        ) : (
          <div onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => { event.preventDefault(); selectFiles([...event.dataTransfer.files]) }}>
            {tab === 'image' && picked.length > 0 ? (
              <>
                <ol className="pick-grid">
                  {picked.map((item, i) => (
                    <li key={item.id} className={dragging === i ? 'dragging' : ''} draggable={!publishing}
                      onDragStart={(event) => { setDragging(i); event.dataTransfer.setData('text/plain', item.id) }}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => { if (dragging === null) return; event.preventDefault(); event.stopPropagation(); moveImage(dragging, i); setDragging(null) }}
                      onDragEnd={() => setDragging(null)}>
                      <img src={item.url} alt={`Photo ${i + 1}: ${item.file.name}`} draggable={false} />
                      <span className="pick-number">{i + 1}</span>
                      <button type="button" className="pick-remove" aria-label={`Remove photo ${i + 1}`} disabled={publishing} onClick={() => removeImage(i)}><X size={14} /></button>
                      <div className="pick-move">
                        <button type="button" aria-label={`Move photo ${i + 1} earlier`} disabled={publishing || i === 0} onClick={() => moveImage(i, i - 1)}><ChevronLeft size={16} /></button>
                        <button type="button" aria-label={`Move photo ${i + 1} later`} disabled={publishing || i === picked.length - 1} onClick={() => moveImage(i, i + 1)}><ChevronRight size={16} /></button>
                      </div>
                    </li>
                  ))}
                  {picked.length < MAX_IMAGES && (
                    <li className="pick-add">
                      <button type="button" disabled={publishing} onClick={() => inputRef.current?.click()}><Plus size={24} /><span>Add</span></button>
                    </li>
                  )}
                </ol>
                <small className="muted">{picked.length} of {MAX_IMAGES} photos. Drag or use the arrows to reorder. The first photo is the cover.</small>
                {!imagesEdited && <button type="button" className="primary-button" onClick={() => setEditorOpen(true)}>Edit photos</button>}
                {imagesEdited && <button type="button" className="secondary-button" onClick={() => setEditorOpen(true)}>Edit photos</button>}
              </>
            ) : (
              <button type="button" className="upload-area" onClick={() => inputRef.current?.click()}>
                {tab === 'video' && picked[0] ? <video src={picked[0].url} controls playsInline preload="metadata" /> : (
                  <><Upload size={30} /><strong>Drag and drop or click to browse</strong><span>{tab === 'video' ? 'MP4, WebM or MOV up to 100 MB' : `Up to ${MAX_IMAGES} photos: PNG, JPG, WebP or GIF, 5 MB each`}</span></>
                )}
              </button>
            )}
          </div>
        )}
        {picked.length > 0 && tab === 'video' && <button type="button" className="secondary-button" disabled={publishing} onClick={() => setVideoOpen(true)}>Edit video</button>}
        <input ref={inputRef} hidden type="file" multiple={tab === 'image'} accept={tab === 'video' ? 'video/*' : IMAGE_TYPES.join(',')}
          onChange={(event) => { selectFiles([...(event.target.files ?? [])]); event.target.value = '' }} />
        {error && <div className="auth-error" role="alert">{error}</div>}
        {(tab !== 'image' || imagesEdited) && <>
          <WallpaperStrip selected={wallpaper} onSelect={setWallpaper as (id: import("./wallpaperLibrary").WallpaperId) => void} />
          <EmojiField><textarea className="field" aria-label="Caption" value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Add a caption. People can search for these words." maxLength={2000} /></EmojiField>
<AiAssist value={caption} onChange={setCaption} context="caption" limit={2000} />
          <div className="create-post-actions"><button type="button" className="secondary-button" onClick={() => void saveDraft()} disabled={publishing}>{publishing ? progress || 'Saving…' : 'Save to Drafts'}</button><button className="primary-button" onClick={() => publish()} disabled={publishing}>{publishing ? progress || 'Publishing…' : 'Publish post'}</button></div>
        </>}
      </section>
      )}

      {drivePromptOpen && driveConnected !== true && (
        <div className="kc-drive-prompt-backdrop" role="presentation" onClick={() => setDrivePromptOpen(false)}>
          <section className="kc-drive-prompt" role="dialog" aria-modal="true" aria-labelledby="kc-drive-prompt-title" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="kc-drive-prompt-close" aria-label="Close" onClick={() => setDrivePromptOpen(false)}><X size={18} /></button>
            <span className="kc-drive-prompt-icon"><Cloud size={28} /></span>
            <p className="kc-drive-prompt-kicker">STORAGE SETUP</p>
            <h2 id="kc-drive-prompt-title">Connect Google Drive</h2>
            <p className="kc-drive-prompt-copy">Connect your Google Drive once to upload photos and videos to your private KikiChat Media folder. KikiChat remembers the connection for your next posts.</p>
            <button type="button" className="primary-button kc-drive-prompt-connect" disabled={driveBusy} onClick={() => void connectGoogleDrive()}>{driveBusy ? 'Connecting…' : 'Connect Google Drive'}</button>
            <button type="button" className="kc-drive-prompt-skip" disabled={driveBusy} onClick={() => setDrivePromptOpen(false)}>Skip for now</button>
            <small>When you skip, we will ask again the next time you create a post or choose a photo or video.</small>
          </section>
        </div>
      )}
    </div>
  )
}
