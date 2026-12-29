import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'

const CODES = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`
const displayNames = new Intl.DisplayNames(['en'], { type: 'region' })
const COUNTRIES = CODES.split(/\\s+/).map((code) => ({
  code,
  name: displayNames.of(code) ?? code,
  flag: `https://flagcdn.com/w40/${code.toLowerCase()}.png`,
})).sort((a, b) => a.name.localeCompare(b.name))

function CountryFlag({ code, url }: { code: string; url: string }) {
  const emoji = String.fromCodePoint(...[...code].map((letter) => 127397 + letter.charCodeAt(0)))
  return <span className="country-flag"><span aria-hidden="true">{emoji}</span><img src={url} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none' }} /></span>
}

export function CountryInput({ value, onChange, placeholder = 'Choose your country' }: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  const root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const selected = COUNTRIES.find((country) => country.code === value)
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    if (!term) return COUNTRIES
    return COUNTRIES.filter((country) =>
      country.name.toLocaleLowerCase().includes(term) || country.code.toLocaleLowerCase() === term
    )
  }, [query])

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const choose = (code: string) => {
    onChange(code)
    setQuery('')
    setOpen(false)
  }

  return (
    <div className="country-picker" ref={root}>
      <button type="button" className={`country-trigger ${open ? 'is-open' : ''} ${value ? 'has-value' : ''}`}
        aria-haspopup="listbox" aria-expanded={open} onClick={() => { setOpen((current) => !current); setQuery('') }}>
        {selected ? <>
          <CountryFlag code={selected.code} url={selected.flag} />
          <span className="country-selected-name">{selected.name}</span>
          <small>{selected.code}</small>
        </> : <>
          <span className="country-placeholder-mark">◎</span>
          <span className="country-selected-name">{placeholder}</span>
        </>}
        <ChevronDown size={17} className="country-chevron" />
      </button>

      {open && <div className="country-menu">
        <label className="country-search">
          <Search size={16} />
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Search countries..." aria-label="Search countries" />
          {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><X size={14} /></button>}
        </label>
        <div className="country-options" role="listbox" aria-label="Countries">
          {filtered.length ? filtered.map((country) => (
            <button type="button" role="option" aria-selected={value === country.code} key={country.code} onClick={() => choose(country.code)}>
              <CountryFlag code={country.code} url={country.flag} />
              <span>{country.name}</span>
              <small>{country.code}</small>
              {value === country.code && <Check size={15} />}
            </button>
          )) : <p className="country-no-results">No country found. Try another name.</p>}
        </div>
        <div className="country-menu-footer">{filtered.length} countries and territories</div>
      </div>}
    </div>
  )
}
