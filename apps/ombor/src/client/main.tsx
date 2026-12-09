import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import './install';
import './styles.css';

// The service worker makes the app installable; the app works without it.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
