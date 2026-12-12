import '@fontsource-variable/inter';
import '@fontsource-variable/literata';
import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { applyNativeInsets, nativeApp } from './lib/native';
import { useStore } from './lib/store';

// ?date=2027-01-15 pretends today is that date (for testing). ?date= clears it.
const params = new URLSearchParams(window.location.search);
if (params.has('date')) {
  const d = params.get('date') ?? '';
  useStore.getState().updateSettings({ dateOverride: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null });
}

// The Android app (android/) serves every file from the APK, so it needs no service worker.
const inAndroidApp = !!nativeApp || navigator.userAgent.includes('ScriptureYearApp');
if (import.meta.env.PROD && 'serviceWorker' in navigator && !inAndroidApp) {
  import('virtual:pwa-register')
    .then(({ registerSW }) => registerSW({ immediate: true }))
    .catch(() => {});
}

applyNativeInsets();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
