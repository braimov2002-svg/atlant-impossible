import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import './focus';
import './install';
import { phone } from './phone';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The phone app has all its screens inside.
if (!phone && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
