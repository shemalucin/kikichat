import './wallpaper-library.css'

export const WALLPAPERS = [
  ['black','Default black'],['graphite','Graphite'],['midnight','Midnight'],['forest','Deep forest'],
  ['plum','Plum dusk'],['ember','Ember'],['obsidian','Obsidian'],['grid','Fine grid'],
  ['stars','Cosmic glow'],['aurora','Aurora'],['glass','Soft glass'],['arcs','Quiet arcs'],['dunes','Night dunes'],
  ['sunset','Sunset flow'],['ocean','Ocean tide'],['candy','Candy pop'],['lavender','Lavender haze'],
  ['mint','Fresh mint'],['coral','Coral glow'],['lemon','Lemonade'],['sky','Blue sky'],['rose','Rose quartz'],
  ['neon','Neon circuit'],['hologram','Holographic'],['confetti','Confetti'],['clouds','Dream clouds'],
  ['comic','Comic pop'],['doodle','Doodle art'],['storybook','Storybook'],['pixel','Pixel world'],['space','Deep space'],['floral','Floral garden'],['marble','Liquid marble'],['rainbow','Rainbow wave'],
] as const

export type WallpaperId = typeof WALLPAPERS[number][0]
export const wallpaperName = (id: string) => WALLPAPERS.find(([key]) => key === id)?.[1] ?? 'Default black'

export function WallpaperStrip({ selected, onSelect }: { selected: string; onSelect: (id: WallpaperId) => void }) {
  return <div className="wallpaper-strip" role="group" aria-label="Choose a post background">
    {WALLPAPERS.map(([id, name]) => <button type="button" key={id} className={selected === id ? 'selected' : ''} aria-pressed={selected === id} onClick={() => onSelect(id)}>
      <i className={`wp-${id}`} /><span>{name}</span>
    </button>)}
  </div>
}
