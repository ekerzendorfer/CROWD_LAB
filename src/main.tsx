import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register GitHub-Pages-safe relative service worker for PWA support
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Service worker registration is optional when blocked by iframe/sandbox policies
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
