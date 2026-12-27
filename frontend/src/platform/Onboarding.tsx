import { useEffect, useState } from 'react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { CountryInput } from './CountryInput'
import { notifyChange } from './data'

/** Shown to new accounts after sign-up: personal details, then a photo. */
export function Onboarding({ me }: { me: string }) {
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [dob, setDob] = useState('')
  const [region, setRegion] = useState('')
  const [image, setImage] = useState('')
  const [zoom, setZoom] = useState(1)
  const [busy, setBusy] = useState(false)
  const latest = new Date()
  latest.setFullYear(latest.getFullYear() - 13)
  const max = latest.toISOString().slice(0, 10)

  useEffect(() => {
    supabase.from('user_settings').select('onboarded').eq('user_id', me).maybeSingle()
      .then(({ data, error }) => { if (!error && !data?.onboarded) setStep(2) })
  }, [me])
  if (!step) return null

  const details = async () => {
    if (!dob || dob > max) return toast('error', 'You must be at least 13 years old.')
    if (!region) return toast('error', 'Choose your country.')
    const { error } = await supabase.from('user_settings').upsert({ user_id: me, date_of_birth: dob, region })
    if (error) return toast('error', 'Could not save your details.')
    setStep(3)
  }

  const finish = async (withPhoto: boolean) => {
    setBusy(true)
    try {
      if (withPhoto) {
        const source = new Image()
        source.src = image
        await source.decode()
        const size = Math.min(source.width, source.height) / zoom
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 400
        canvas.getContext('2d')!.drawImage(source, (source.width - size) / 2, (source.height - size) / 2, size, size, 0, 0, 400, 400)
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
        const path = `${me}/avatar.jpg`
        const upload = await supabase.storage.from('avatars').upload(path, blob!, { upsert: true, contentType: 'image/jpeg' })
        if (upload.error) throw upload.error
        const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
        const update = await supabase.from('profiles').update({ avatar_url: `${url}?v=${Date.now()}` }).eq('id', me)
        if (update.error) throw update.error
      }
      const { error } = await supabase.from('user_settings').update({ onboarded: true }).eq('user_id', me)
      if (error) throw error
      setStep(0)
      notifyChange()
    } catch { toast('error', 'Could not finish. Try again or skip the photo.') }
    setBusy(false)
  }

  const pick = (file?: File) => {
    if (!file?.type.startsWith('image/') || file.size > 5_000_000) return toast('error', 'Choose an image under 5 MB.')
    setImage(URL.createObjectURL(file))
  }

  return (
    <div className="onboard" role="dialog" aria-modal="true" aria-label="Set up your account">
      <div className="onboard-card" key={step}>
        <progress max={3} value={step} />
        <small>Step {step} of 3</small>
        {step === 2 ? <>
          <h2>About you</h2>
          <label>Date of birth<input className="field" type="date" max={max} value={dob} onChange={(e) => setDob(e.target.value)} /></label>
          <label>Country or region<CountryInput value={region} onChange={setRegion} /></label>
          <button className="primary-button" onClick={details}>Continue</button>
        </> : <>
          <h2>Add a profile photo</h2>
          <label className="onboard-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]) }}>
            {image ? <img src={image} alt="Preview" style={{ transform: `scale(${zoom})` }} /> : <span>Drop a photo or click</span>}
            <input type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {image && <label>Zoom<input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>}
          {busy && <progress />}
          <button className="primary-button" disabled={!image || busy} onClick={() => finish(true)}>Finish & go to KikiChat</button>
          <button className="secondary-button" disabled={busy} onClick={() => finish(false)}>Skip for now</button>
        </>}
      </div>
    </div>
  )
}
