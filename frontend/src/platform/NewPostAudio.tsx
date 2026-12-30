import { EmojiField } from '../emoji/EmojiField'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff, Music2, Send, X } from 'lucide-react'
import { MusicPicker, type MusicPick } from '../music/MusicPicker'
import type { EditorPhoto } from '../editor/PhotoStudio'
import './new-post-audio.css'

export type AudioSelection = MusicPick & { showArtwork: boolean }

const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function NewPostAudio({ photos = [], videoSrc, caption, onCaptionChange, onBack, onShare, sharing, progress, shareError }: {
  photos?: EditorPhoto[]
  videoSrc?: string
  caption: string
  onCaptionChange: (caption: string) => void
  onBack: () => void
  onShare: (selection: AudioSelection | null) => void
  sharing: boolean
  progress: string
  shareError: string
}) {
  const [photoIndex, setPhotoIndex] = useState(0)
  const [selected, setSelected] = useState<MusicPick | null>(null)
  const [showArtwork, setShowArtwork] = useState(true)
  const share = () => onShare(selected ? { ...selected, showArtwork } : null)
  const photo = photos[photoIndex] ?? photos[0]

  return (
    <section className="new-post-audio">
      <header className="new-post-audio-header">
        <button type="button" className="audio-back-button" onClick={onBack}><ArrowLeft size={16} /> Back to Edit</button>
        <div className="new-post-audio-title"><strong>Add Music</strong><small>KikiChat Creator Studio · New Post</small></div>
        <button type="button" className="audio-share-button" onClick={share} disabled={sharing}>
          {sharing ? progress || 'Sharing…' : <>Share Post <Send size={15} /></>}
        </button>
      </header>

      {shareError && <p className="audio-share-error" role="alert">{shareError}</p>}
      <div className="new-post-audio-content">
        <section className="audio-post-preview" aria-label="Post preview">
          <div className="audio-post-photo">
            {videoSrc ? <video src={videoSrc} controls muted playsInline preload="metadata" /> : photo ? <img src={photo.url} alt={`Edited photo ${photoIndex + 1}`} /> : null}
            {!videoSrc && photos.length > 1 && <span className="audio-photo-counter">{photoIndex + 1}/{photos.length}</span>}
            {!videoSrc && photos.length > 1 && <>
              <button type="button" className="audio-photo-nav prev" aria-label="Previous photo" disabled={photoIndex === 0} onClick={() => setPhotoIndex(index => index - 1)}><ArrowLeft size={16} /></button>
              <button type="button" className="audio-photo-nav next" aria-label="Next photo" disabled={photoIndex === photos.length - 1} onClick={() => setPhotoIndex(index => index + 1)}><ArrowRight size={16} /></button>
            </>}
            {selected && <div className="audio-photo-track-pill">
              {showArtwork && (selected.track.artworkUrl ? <img className="audio-pill-artwork" src={selected.track.artworkUrl} alt="" /> : <span className="audio-pill-placeholder"><Music2 size={18} /></span>)}
              <span className="audio-pill-copy">
                <strong>{selected.track.title}</strong>
                <small>{selected.track.artist}, {formatTime(selected.duration)}</small>
              </span>
              <button type="button" className="audio-pill-remove" aria-label="Remove selected song" disabled={sharing} onClick={() => setSelected(null)}><X size={15} /></button>
            </div>}
          </div>
          {!videoSrc && photos.length > 1 && <div className="audio-photo-dots">{photos.map((item, index) => <button type="button" key={item.id} className={photoIndex === index ? 'active' : ''} aria-label={`Preview photo ${index + 1}`} onClick={() => setPhotoIndex(index)} />)}</div>}
        </section>

        <section className="audio-post-controls">
          <div className="audio-caption-card">
            <EmojiField><textarea aria-label="Post caption" maxLength={2200} value={caption} onChange={event => onCaptionChange(event.target.value)} placeholder="Write a caption, add #hashtags or @mention friends..." /></EmojiField>
            <div className="audio-caption-footer">
              <span>{caption.length} / 2200</span>
            </div>
          </div>

          <section className="audio-track-panel">
            {selected && <div className="audio-artwork-controls"><span><strong>Song cover on media</strong><small>{showArtwork ? 'Visible on your photo or video' : 'Hidden · song audio will still play'}</small></span><button type="button" aria-pressed={showArtwork} onClick={() => setShowArtwork(value => !value)}>{showArtwork ? <><EyeOff size={15} /> Hide cover</> : <><Eye size={15} /> Show cover</>}</button></div>}
            <MusicPicker asFile={false} maxLength={30} defaultLength={15} actionLabel="Use this part" onPick={(pick) => { setSelected(pick); setShowArtwork(true) }} />
          </section>
        </section>
      </div>
    </section>
  )
}
