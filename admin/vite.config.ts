import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // Hostnames the v0 preview proxy uses while developing in the workspace.
    allowedHosts: ['media-dashboard-views-4986c3dc82af534b.v0.build', 'kikichat-admin.onrender.com', '.v0.build'],
  },
})
