import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// These screens are public in App.tsx. Static hosts must serve the app shell
// here too, even when SPA rewrites are unavailable or /about contains assets.
export const PUBLIC_PAGES = ['about', 'help', 'help-center', 'privacy', 'terms'] as const

export async function writePublicPages(outputDir: string) {
  const html = await readFile(join(outputDir, 'index.html'), 'utf8')
  await Promise.all(PUBLIC_PAGES.map(async (page) => {
    const directory = join(outputDir, page)
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'index.html'), html)
  }))
}
