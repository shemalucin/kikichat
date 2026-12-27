import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

/** Writes sw.js with this build's file list, so every deployment is picked up as an update. */
const serviceWorker = (): Plugin => ({
  name: 'service-worker',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const assets = ['/index.html', '/manifest.webmanifest', '/logo.png', '/icon-192.png', ...Object.keys(bundle).filter((f) => f.startsWith('assets/')).map((f) => '/' + f)]
    const template = readFileSync('sw.js', 'utf8')
    const version = createHash('sha256').update(assets.join() + template).digest('hex').slice(0, 10)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const VERSION = '${version}'\nconst ASSETS = ${JSON.stringify(assets)}\n${template}` })
  },
})

// https://vite.dev/config/
const proxy = { '/api': 'http://localhost:4000' }

export default defineConfig({
  plugins: [react(), serviceWorker()],
  // strictPort: email links and the backend's allowed origin expect port 5173.
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 5173, strictPort: true, proxy },
})
