import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { writePublicPages } from './scripts/public-pages.js'

/** Gives public screens an app shell on hosts that do not apply SPA rewrites. */
const publicPages = (): Plugin => ({
  name: 'public-pages',
  apply: 'build',
  async writeBundle(options) {
    await writePublicPages(options.dir || 'dist')
  },
})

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

export default defineConfig(({ mode }) => {
  // Render currently stores these as SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY.
  // Expose only the public values to the browser build; never expose SUPABASE_SECRET_KEY.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(env.VITE_SUPABASE_URL || env.SUPABASE_URL || ''),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || ''),
    },
    plugins: [react(), serviceWorker(), publicPages()],
    server: {
      // Hostname the v0 preview proxy uses while developing in the workspace.
      allowedHosts: ['redesign-about-page-02ec6f42e1c3daaf.v0.build'],
    },
  }
})
