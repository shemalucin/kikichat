import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const src = join(import.meta.dir, '..', 'src')
const main = readFileSync(join(src, 'main.tsx'), 'utf8')
const globalStyles = readFileSync(join(src, 'index.css'), 'utf8')

test('the app entry point does not load the retired global dark-only stylesheet', () => {
  expect(main).not.toContain("global-black.css")
})

test('the global canvas follows the selected light or dark preference', () => {
  expect(globalStyles).toContain(':root[data-theme="light"]')
  expect(globalStyles).toContain('--app-bg: #f4f5f7')
  expect(globalStyles).toContain('--app-bg: #000000')
  expect(globalStyles).not.toContain('color-scheme: dark !important')
  expect(globalStyles).not.toContain('background: #000000 !important')
})
