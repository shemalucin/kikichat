import { useMemo, useState } from 'react'
import { Check, Languages, Search } from 'lucide-react'
import { translate } from './i18n'

const LANGUAGE_CODES = `aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu`
const FULL_TRANSLATIONS = new Set(['en', 'rw', 'fr', 'sw'])
const englishNames = new Intl.DisplayNames(['en'], { type: 'language' })
const nativeNames = (code: string) => {
  try { return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? englishNames.of(code) ?? code }
  catch { return englishNames.of(code) ?? code }
}
const LANGUAGES = LANGUAGE_CODES.split(/\\s+/).map((code) => ({
  code,
  name: englishNames.of(code) ?? code,
  nativeName: nativeNames(code),
  translated: FULL_TRANSLATIONS.has(code),
})).sort((a, b) => a.name.localeCompare(b.name))

export function LanguagePicker({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    const found = LANGUAGES.filter((language) =>
      language.name.toLocaleLowerCase().includes(term) ||
      language.nativeName.toLocaleLowerCase().includes(term) ||
      language.code.toLowerCase().includes(term)
    )
    return expanded || term ? found : found.filter((language) => language.translated)
  }, [query, expanded])
  const selected = LANGUAGES.find((language) => language.code === value)
  const t = (text: string) => translate(text, value)

  return (
    <div className="language-picker">
      <div className="language-picker-heading">
        <span><Languages size={17} /> {t('Website language')}</span>
        <strong>{LANGUAGES.length}+ {t('languages')}</strong>
      </div>
      <label className="language-search">
        <Search size={17} />
        <input value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder={t('Search by language name or code...')} aria-label={t('Search languages')} />
        {query && <button type="button" onClick={() => setQuery('')} aria-label={t('Clear search')}>×</button>}
      </label>
      <div className="language-selected">
        <span>{t('Selected language')}</span>
        <strong>{selected ? `${selected.nativeName} · ${selected.name}` : value}</strong>
      </div>
      <div className="language-options" role="listbox" aria-label={t('Languages')}>
        {filtered.length ? filtered.map((language) => (
          <button type="button" role="option" aria-selected={value === language.code}
            className={value === language.code ? 'selected' : ''} key={language.code} onClick={() => onChange(language.code)}>
            <span className="language-option-copy"><strong>{language.name}</strong><small>{language.nativeName} · {language.code.toUpperCase()}</small></span>
            {language.translated ? <small className="language-ready">{t('Translated')}</small> : <small className="language-beta">{t('More translations')}</small>}
            {value === language.code && <Check size={16} />}
          </button>
        )) : <p className="language-empty">{t('No language found. Try another search.')}</p>}
      </div>
      {!query && <button type="button" className="language-show-all" onClick={() => setExpanded((current) => !current)}>
        {expanded ? t('Show supported languages only') : t('Browse all languages')}
      </button>}
      <p className="language-note">{t('Full interface translations are currently available in English, Kinyarwanda, French and Kiswahili. Other languages are listed and will use English until their translation pack is added.')}</p>
    </div>
  )
}
