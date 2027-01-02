import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const src = join(import.meta.dir, '..', 'src')
const classes = (css: string) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.(st-[\w-]+)/g)].map((m) => m[1]))

// Route stylesheets stay loaded after you leave the route. The editor once shared
// the st- prefix with Settings, which broke the Settings layout until a refresh.
test('no other route stylesheet styles a Settings class', () => {
  const settings = classes(readFileSync(join(src, 'platform', 'settings.css'), 'utf8'))
  const shared = new Set(['global-black.css', 'theme-overrides.css', 'settings.css'])
  const clashes = (readdirSync(src, { recursive: true }) as string[])
    .filter((file) => file.endsWith('.css') && !shared.has(file.split(/[\\/]/).pop()!))
    .flatMap((file) => [...classes(readFileSync(join(src, file), 'utf8'))].filter((name) => settings.has(name)).map((name) => `${file}: .${name}`))
  expect(clashes).toEqual([])
})
