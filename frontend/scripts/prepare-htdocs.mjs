#!/usr/bin/env node
/**
 * Copies the production build (dist/) into frontend/htdocs/ so the folder can be
 * uploaded to InfinityFree's htdocs directory as-is. Run through `npm run htdocs`,
 * which builds the app first. Exits non-zero when a required file or a referenced
 * asset is missing.
 */
import { existsSync } from 'node:fs'
import { cp, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const publicDir = join(root, 'public')
const htdocs = join(root, 'htdocs')

const requiredFiles = [
  '.htaccess',
  'index.html',
  'config.js',
  'manifest.webmanifest',
  'sw.js',
  'logo.png',
  'icon-192.png',
  'icon-512.png',
]

async function walk(dir) {
  let files = 0
  let bytes = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      const nested = await walk(full)
      files += nested.files
      bytes += nested.bytes
    } else {
      files += 1
      bytes += (await stat(full)).size
    }
  }
  return { files, bytes }
}

async function main() {
  if (!existsSync(join(dist, 'index.html'))) {
    throw new Error('dist/index.html is missing — run the build first (npm run build).')
  }

  await rm(htdocs, { recursive: true, force: true })
  await mkdir(htdocs, { recursive: true })
  await cp(dist, htdocs, { recursive: true })

  // Vite copies public/ into dist/, but dotfiles are easy to lose when copying by hand.
  if (!existsSync(join(htdocs, '.htaccess'))) {
    await cp(join(publicDir, '.htaccess'), join(htdocs, '.htaccess'))
  }

  const missing = requiredFiles.filter((file) => !existsSync(join(htdocs, file)))
  if (missing.length) throw new Error(`htdocs is missing required files: ${missing.join(', ')}`)

  const broken = new Set()
  const checkReference = (url, source) => {
    if (!url.startsWith('/') || url.startsWith('//')) return
    const clean = url.split(/[?#]/)[0]
    if (!clean || clean === '/') return
    const target = join(htdocs, decodeURIComponent(clean))
    if (!target.startsWith(htdocs + sep)) return
    if (!existsSync(target) && !existsSync(join(target, 'index.html'))) {
      broken.add(`${source} -> ${url}`)
    }
  }

  const html = await readFile(join(htdocs, 'index.html'), 'utf8')
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) checkReference(url, 'index.html')

  const assetPattern =
    /\/(?:about|assets|group-avatars)\/[\w./-]+\.(?:webp|png|jpe?g|svg|mp4|webm|mp3|wav|woff2?|css|js)/g
  for (const file of await readdir(join(htdocs, 'assets'))) {
    if (!/\.(?:js|css)$/.test(file)) continue
    const text = await readFile(join(htdocs, 'assets', file), 'utf8')
    for (const match of text.match(assetPattern) ?? []) checkReference(match, `assets/${file}`)
  }
  if (broken.size) throw new Error(`broken references found:\n  ${[...broken].join('\n  ')}`)

  const { files, bytes } = await walk(htdocs)
  console.log(`htdocs ready: ${files} files, ${(bytes / 1024 / 1024).toFixed(2)} MB -> ${relative(process.cwd(), htdocs) || '.'}`)
  console.log('Upload the contents of frontend/htdocs to the htdocs folder on InfinityFree.')
}

main().catch((error) => {
  console.error(`prepare-htdocs: ${error.message}`)
  process.exit(1)
})
