import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Globe2, Search, X } from 'lucide-react'

const CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EH ER ES ET FI FJ FK FM FO FR GA GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
const displayNames = new Intl.DisplayNames(['en'], { type: 'region' })
export const COUNTRIES = CODES.split(/\s+/).map((code) => ({
  code, name: displayNames.of(code) ?? code,
  flag: String.fromCodePoint(...[...code].map((letter) => 127397 + letter.charCodeAt(0))),
})).sort((a, b) => a.name.localeCompare(b.name))

function CountryFlag({ country }: { country: (typeof COUNTRIES)[number] }) {
  return <span className="country-flag" aria-hidden="true">
    <span>{country.flag}</span>
    <img src={'https://flagcdn.com/w40/' + country.code.toLowerCase() + '.png'} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true }} />
  </span>
}

export function CountryInput({ value, onChange, placeholder = 'Choose your country of birth' }: {
  value: string; onChange: (value: string) => void; placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const selected = COUNTRIES.find((country) => country.code === value)
  const filtered = useMemo(() => {
    const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()
    const term = normalize(query)
    if (!term) return COUNTRIES
    return COUNTRIES.filter((country) =>
      normalize(country.name).includes(term) ||
      country.code.toLowerCase().startsWith(term)
    )
  }, [query])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKeyDown)
    const timer = window.setTimeout(() => searchRef.current?.focus(), 40)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      window.clearTimeout(timer)
    }
  }, [open])

  const choose = (code: string) => { onChange(code); setQuery(''); setOpen(false) }

  return <div className="country-picker">
    <button type="button" className="country-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setQuery(''); setOpen(true) }}>
      {selected ? <><CountryFlag country={selected} /><span className="country-selected-name">{selected.name}</span></> :
        <><Globe2 size={19} aria-hidden="true"/><span className="country-selected-name">{placeholder}</span></>}
      <ChevronDown size={18} className="country-chevron" aria-hidden="true"/>
    </button>
    {open && <div className="country-picker-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) setOpen(false)
    }}>
      <section className="country-picker-panel" role="dialog" aria-modal="true" aria-labelledby="country-picker-title">
        <header className="country-picker-header">
          <div><h3 id="country-picker-title">Country of birth</h3><p>Select the country where you were born</p></div>
          <button type="button" className="country-picker-close" aria-label="Close country selector" onClick={() => setOpen(false)}><X size={20}/></button>
        </header>
        <div className="country-picker-search" role="search">
          <Search className="country-picker-search-icon" size={18} aria-hidden="true"/>
          <input
            ref={searchRef}
            className="country-picker-search-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by country name or code"
            aria-label="Search by country name or code"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {query && (
            <button
              type="button"
              className="country-picker-search-clear"
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              <X size={15} aria-hidden="true"/>
            </button>
          )}
        </div>
        <div className="country-picker-list" role="listbox" aria-label="Countries">
          {filtered.length ? filtered.map((country) => <button type="button" role="option" aria-selected={value === country.code} key={country.code}
            className={value === country.code ? 'is-selected' : ''} onClick={() => choose(country.code)}>
            <CountryFlag country={country} /><span>{country.name}</span>
            <span className="country-radio">{value === country.code && <Check size={13}/>}</span>
          </button>) : <p className="country-picker-empty">No country found. Try another search.</p>}
        </div>
        <footer className="country-picker-footer"><span>{query.trim() ? `${filtered.length} matching results` : `${COUNTRIES.length} countries and territories`}</span><span>Type to filter the list</span></footer>
      </section>
    </div>}
  </div>
}
