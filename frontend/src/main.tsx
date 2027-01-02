import { ErrorBoundary } from './components/ErrorBoundary'
import './platform/prefs'
import { startServiceWorker } from './pwa'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './components/SplashScreen.css'
import App from './App.tsx'
import './global-black.css'
import { ToastProvider } from './components/Toast.tsx'
import { SplashScreen } from './components/SplashScreen'
import { PWAInstallPrompt } from './components/PWAInstallPrompt'

startServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <SplashScreen />
      <PWAInstallPrompt />
      <ErrorBoundary><App /></ErrorBoundary>
    </ToastProvider>
  </StrictMode>,
)
