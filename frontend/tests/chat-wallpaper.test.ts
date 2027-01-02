import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const platform = join(import.meta.dir, '..', 'src', 'platform')
const chatCss = readFileSync(join(platform, 'chat.css'), 'utf8')
const wallpaperCss = [
  readFileSync(join(platform, 'chat', 'wallpapers.css'), 'utf8'),
  readFileSync(join(platform, 'wallpaper-library.css'), 'utf8'),
].join('\n')
const wallpaperSource = readFileSync(join(platform, 'wallpaperLibrary.tsx'), 'utf8')

test('chat thread preserves selected wallpaper background images', () => {
  expect(chatCss).toContain(':root .kchat .kc-thread { background-color: #000 !important; }')
  expect(chatCss).not.toContain(':root .kchat .kc-thread { background: #000 !important; }')
  expect(chatCss).toContain('.kchat .kc-thread { background-color:#000; }')
  expect(chatCss).not.toContain('.kchat .kc-thread { background:#000; }')
})

test('every wallpaper picker option has a matching visual style', () => {
  const ids = [...wallpaperSource.matchAll(/\['([a-z-]+)','/g)].map((match) => match[1])
  const styled = new Set([...wallpaperCss.matchAll(/\.wp-([a-z-]+)\s*\{/g)].map((match) => match[1]))
  expect(ids.length).toBeGreaterThan(20)
  expect(ids.filter((id) => !styled.has(id))).toEqual([])
})
