import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface DeferredInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __geoinformaticsInstallPrompt?: DeferredInstallPromptEvent;
  }
}

// Chromium can fire beforeinstallprompt before React effects are mounted.
// Capture it at boot so the visible install button never misses the native
// one-click installer merely because the app loaded quickly.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  window.__geoinformaticsInstallPrompt = event as DeferredInstallPromptEvent;
  window.dispatchEvent(new Event('geoinformatics-install-available'));
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const registerWorker = () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('Service worker registration failed:', error));
  };
  if (document.readyState === 'complete') registerWorker();
  else window.addEventListener('load', registerWorker, { once: true });
}

createRoot(document.getElementById('root')!).render(<App />);
