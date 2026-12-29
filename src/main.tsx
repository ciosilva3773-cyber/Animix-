import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initNativeSafeAreaSync, isNativeAndroidApp } from './utils/nativeBridge';

try {
  initNativeSafeAreaSync();
} catch {
  // ignora indisponibilidade da ponte nativa
}

if (
  typeof window !== 'undefined' &&
  (import.meta.env.DEV || Capacitor.isNativePlatform() || isNativeAndroidApp())
) {
  const hadController =
    'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then(async (regs) => {
        if (regs.length === 0) return;
        await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
        if (hadController && !window.sessionStorage.getItem('animix_sw_purged')) {
          window.sessionStorage.setItem('animix_sw_purged', '1');
          window.location.reload();
        }
      })
      .catch(() => {});
  }

  if ('caches' in window) {
    window.caches
      .keys()
      .then((keys) => {
        keys
          .filter((k) => /workbox|vite-pwa|precache/i.test(k))
          .forEach((k) => {
            void window.caches.delete(k);
          });
      })
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
