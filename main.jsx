import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './index.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline support: cache the app on the device (skipped where service workers aren't allowed, e.g. previews).
import('virtual:pwa-register').then(({ registerSW }) => {
  try { registerSW({ immediate: true, onRegisterError() {} }); } catch { /* not supported here */ }
}).catch(() => {});
