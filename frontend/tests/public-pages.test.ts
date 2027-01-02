import { expect, test } from 'bun:test'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PUBLIC_PAGES, writePublicPages } from '../scripts/public-pages'

test('About and Help Center have real HTML entry points on static hosts', async () => {
  const output = await mkdtemp(join(tmpdir(), 'kikichat-public-pages-'))
  const html = '<!doctype html><div id="root"></div><script type="module" src="/assets/app.js"></script>'
  try {
    await writeFile(join(output, 'index.html'), html)
    await mkdir(join(output, 'about', 'videos'), { recursive: true })
    await writeFile(join(output, 'about', 'videos', 'existing.webp'), 'existing image')
    await writePublicPages(output)
    for (const page of PUBLIC_PAGES) {
      expect(await readFile(join(output, page, 'index.html'), 'utf8')).toBe(html)
    }
    expect(await readFile(join(output, 'about', 'videos', 'existing.webp'), 'utf8')).toBe('existing image')
    expect(await readFile(join(output, 'index.html'), 'utf8')).toBe(html)
    // Rebuilding must replace entry points with the new version, not cache old HTML.
    await writeFile(join(output, 'index.html'), html + '\n<!-- updated build -->')
    await writePublicPages(output)
    expect(await readFile(join(output, 'help', 'index.html'), 'utf8')).toBe(html + '\n<!-- updated build -->')
  } finally {
    await rm(output, { recursive: true, force: true })
  }
})
