import { useEffect, useState } from 'react'
import { CalendarDays, Camera, Check, Cloud, ImagePlus, MapPin, Sparkles } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'
import { CountryInput } from './CountryInput'
import { notifyChange } from './data'
import { translate } from './i18n'
import { usePrefs } from './prefs'

const MIN_DOB = '1900-01-01'
const AVATARS = [
  { name: 'Mika', seed: 'Kiki-Mika', background: 'f7d7d2' },
  { name: 'Noah', seed: 'Kiki-Noah', background: 'dbeafe' },
  { name: 'Amina', seed: 'Kiki-Amina', background: 'fce7b2' },
  { name: 'Leo', seed: 'Kiki-Leo', background: 'd9f2e6' },
  { name: 'Nia', seed: 'Kiki-Nia', background: 'e9ddff' },
  { name: 'Theo', seed: 'Kiki-Theo', background: 'fbd5a8' },
  { name: 'Zuri', seed: 'Kiki-Zuri', background: 'd6ecf3' },
  { name: 'Alex', seed: 'Kiki-Alex', background: 'f1d9e8' },
].map((avatar) => ({
  ...avatar,
  url: 'https://api.dicebear.com/9.x/notionists/svg?seed=' + encodeURIComponent(avatar.seed) + '&backgroundColor=' + avatar.background,
}))

function localDate(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
function isRealDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(value + 'T00:00:00')
  return !Number.isNaN(parsed.getTime()) && localDate(parsed) === value
}

async function getDriveStatus() {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return false
  const response = await fetch(API_URL + '/api/drive/google/status', {
    headers: { Authorization: 'Bearer ' + data.session.access_token },
  })
  if (!response.ok) return false
  const result = await response.json().catch(() => null)
  return Boolean(result?.connected)
}

export function Onboarding({ me }: { me: string }) {
  const toast = useToast()
  const prefs = usePrefs()
  const [step, setStep] = useState<0 | 2 | 3 | 4>(0)
  const [dob, setDob] = useState('')
  const [country, setCountry] = useState('')
  const [region, setRegion] = useState('')
  const [detailError, setDetailError] = useState('')
  const [image, setImage] = useState('')
  const [selectedAvatar, setSelectedAvatar] = useState(AVATARS[0].url)
  const [zoom, setZoom] = useState(1)
  const [busy, setBusy] = useState(false)
  const [driveBusy, setDriveBusy] = useState(false)

  const cutoff = new Date()
  cutoff.setFullYear(cutoff.getFullYear() - 13)
  const maxDate = localDate(cutoff)
  const t = (text: string) => translate(text, prefs.language)

  useEffect(() => {
    let live = true
    void supabase.from('user_settings')
      .select('onboarded,date_of_birth,country_of_birth,region')
      .eq('user_id', me).maybeSingle()
      .then(async ({ data, error }) => {
        if (!live) return
        if (error) {
          toast('error', 'Could not load account setup. Refresh and try again.')
          return
        }

        const legacyRegion = Boolean(data?.country_of_birth && data.region === data.country_of_birth)
        const hasDetails = Boolean(data?.date_of_birth && data?.country_of_birth && data?.region && !legacyRegion)
        setDob(data?.date_of_birth ?? '')
        setCountry(data?.country_of_birth ?? '')
        setRegion(legacyRegion ? '' : data?.region ?? '')

        if (data?.onboarded && hasDetails) {
          setStep(0)
          return
        }
        if (!hasDetails) {
          setStep(2)
          return
        }

        try {
          const connected = await getDriveStatus()
          if (live) setStep(connected ? 4 : 3)
        } catch {
          if (live) setStep(3)
        }
      })
    return () => { live = false }
  }, [me, toast])

  useEffect(() => () => {
    if (image.startsWith('blob:')) URL.revokeObjectURL(image)
  }, [image])

  if (!step) return null

  const details = async () => {
    setDetailError('')
    if (!dob || !isRealDate(dob)) return setDetailError(t('Enter a real date using the calendar.'))
    if (dob < MIN_DOB) return setDetailError(t('Enter a realistic date of birth (1900 or later).'))
    if (dob > maxDate) return setDetailError(t('You must be at least 13 years old to create an account.'))
    if (!country) return setDetailError(t('Choose the country where you were born.'))
    if (region.trim().length < 2 || region.trim().length > 80) {
      return setDetailError(t('Enter a region or province between 2 and 80 characters.'))
    }

    setBusy(true)
    const { error } = await supabase.from('user_settings').upsert({
      user_id: me,
      date_of_birth: dob,
      country_of_birth: country,
      region: region.trim(),
      onboarded: false,
    }, { onConflict: 'user_id' })
    setBusy(false)
    if (error) {
      setDetailError(t('We could not save your details. Please try again.'))
      return
    }
    // A returning user may already have connected Drive before completing profile details.
    let connected = false
    try { connected = await getDriveStatus() } catch { connected = false }
    setStep(connected ? 4 : 3)
  }

  const connectDrive = async () => {
    setDriveBusy(true)
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session) throw new Error('Please sign in again.')
      const response = await fetch(API_URL + '/api/drive/google/connect', {
        headers: { Authorization: 'Bearer ' + data.session.access_token },
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.url) {
        throw new Error(result?.error?.message || 'Google Drive could not be connected. Try again.')
      }
      window.location.assign(result.url)
    } catch (error) {
      toast('error', (error as Error).message)
      setDriveBusy(false)
    }
  }

  const skipDrive = () => setStep(4)

  const pick = (file?: File) => {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5_000_000) {
      toast('error', t('Choose a JPG, PNG or WebP image under 5 MB.'))
      return
    }
    setSelectedAvatar('')
    setImage(URL.createObjectURL(file))
  }

  const finish = async (withAvatar: boolean) => {
    setBusy(true)
    try {
      if (withAvatar) {
        let avatarUrl = selectedAvatar
        if (image) {
          const source = new Image()
          source.src = image
          await source.decode()
          const size = Math.min(source.width, source.height) / zoom
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 400
          const context = canvas.getContext('2d')
          if (!context) throw new Error('Image editor unavailable')
          context.drawImage(source, (source.width - size) / 2, (source.height - size) / 2, size, size, 0, 0, 400, 400)
          const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
          if (!blob) throw new Error('Image could not be prepared')
          const path = me + '/avatar.jpg'
          const upload = await supabase.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
          if (upload.error) throw upload.error
          const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
          avatarUrl = url + '?v=' + Date.now()
        }
        if (!avatarUrl) throw new Error('Choose an avatar or upload a photo.')
        const update = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', me)
        if (update.error) throw update.error
      }
      const { error } = await supabase.from('user_settings').upsert({ user_id: me, onboarded: true }, { onConflict: 'user_id' })
      if (error) throw error
      setStep(0)
      notifyChange()
    } catch {
      toast('error', t('Could not finish setup. Try again or skip the photo.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="onboard" role="dialog" aria-modal="true" aria-label={t('Set up your account')}>
      <div className={'onboard-card ' + (step === 2 ? 'onboard-details' : step === 3 ? 'onboard-drive-step' : 'onboard-avatar-step')} key={step}>
        <div className="onboard-topline">
          <div className="onboard-step"><span>{t('ACCOUNT SETUP')}</span><strong>{step}/4</strong></div>
          <div className="onboard-progress"><i style={{ width: step === 2 ? '50%' : step === 3 ? '75%' : '100%' }} /></div>
        </div>
        {step === 2 ? <>
          <div className="onboard-heading">
            <span className="onboard-kicker"><Sparkles size={14} /> {t('A LITTLE ABOUT YOU')}</span>
            <h2>{t('Let’s set up your profile')}</h2>
            <p>{t('Add your date of birth, country of birth and your region or province.')}</p>
          </div>
          <label className="onboard-field">
            <span>{t('Date of birth')}</span>
            <span className="onboard-date-input"><input className="field" type="date" min={MIN_DOB} max={maxDate} value={dob} onChange={(event) => { setDob(event.target.value); setDetailError('') }} aria-label={t('Date of birth')} /><CalendarDays size={19} aria-hidden="true" /></span>
            <small>{t('You must be 13 or older. Dates before 1900 are not accepted.')}</small>
          </label>
          <label className="onboard-field">
            <span>{t('Country of birth')}</span>
            <CountryInput value={country} onChange={(value) => { setCountry(value); setRegion(''); setDetailError('') }} placeholder={t('Choose your country of birth')} />
          </label>
          <label className="onboard-field">
            <span><MapPin size={14} /> {t('Region / Province')}</span>
            <input className="field" type="text" autoComplete="address-level1" maxLength={80} value={region} onChange={(event) => { setRegion(event.target.value); setDetailError('') }} placeholder={t('e.g. Kigali City')} />
          </label>
          {detailError && <p className="onboard-error" role="alert">{detailError}</p>}
          <button className="primary-button onboard-primary" disabled={busy} onClick={() => void details()}>{busy ? t('Saving...') : t('Continue to Step 3')}</button>
          <p className="onboard-private">{t('Your date of birth and location are private and are not shown on your public profile.')}</p>
        </> : step === 3 ? <>
          <div className="onboard-heading">
            <span className="onboard-kicker"><Cloud size={14} /> {t('CONNECT YOUR STORAGE')}</span>
            <h2>{t('Connect Google Drive')}</h2>
            <p>{t('Save your photos and videos directly to your own Google Drive. Connect once and KikiChat will remember this connection for future posts.')}</p>
          </div>
          <div className="onboard-drive-card">
            <Cloud size={27} aria-hidden="true" />
            <div><strong>{t('Your private KikiChat Media folder')}</strong><small>{t('KikiChat stores secure file references and media details in its database. Your Google Drive stores the original photos and videos.')}</small></div>
          </div>
          <button className="primary-button onboard-primary" disabled={driveBusy} onClick={() => void connectDrive()}>{driveBusy ? t('Connecting...') : t('Connect Google Drive')}</button>
          <button className="onboard-skip" disabled={driveBusy} onClick={skipDrive}>{t('Skip for now — ask me when I post')}</button>
          <p className="onboard-private">{t('You only need to connect once. You can disconnect or change your Drive later in Settings.')}</p>
        </> : <>
          <div className="onboard-heading">
            <span className="onboard-kicker"><Camera size={14} /> {t('MAKE IT YOURS')}</span>
            <h2>{t('Choose your profile picture')}</h2>
            <p>{t('Pick a small illustrated avatar or upload your own photo.')}</p>
          </div>
          <div className="onboard-avatar-grid" aria-label={t('Choose an avatar')}>
            {AVATARS.map((avatar) => <button type="button" key={avatar.seed}
              className={selectedAvatar === avatar.url ? 'selected' : ''}
              aria-pressed={selectedAvatar === avatar.url}
              onClick={() => { setSelectedAvatar(avatar.url); setImage('') }}>
              <img src={avatar.url} alt={avatar.name} loading="lazy" />
              <span>{avatar.name}</span>
              {selectedAvatar === avatar.url && <i><Check size={12} /></i>}
            </button>)}
          </div>
          <label className="onboard-upload">
            {image ? <img src={image} alt={t('Your photo preview')} /> : <span className="onboard-upload-icon"><ImagePlus size={19} /></span>}
            <span><strong>{image ? t('Your photo is ready') : t('Upload your own photo')}</strong><small>{t('JPG, PNG or WebP · up to 5 MB')}</small></span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { pick(event.target.files?.[0]); event.target.value = '' }} />
          </label>
          {image && <label className="onboard-zoom">{t('Adjust crop')}<input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>}
          <button className="primary-button onboard-primary" disabled={busy || (!selectedAvatar && !image)} onClick={() => void finish(true)}>{busy ? t('Finishing...') : t('Finish setup')}</button>
          <button className="onboard-skip" disabled={busy} onClick={() => void finish(false)}>{t('Skip photo for now')}</button>
        </>}
      </div>
    </div>
  )
}
