import { createRoot } from 'react-dom/client';
import CustomerApi from './pages/CustomerApi';
import './index.css';

const root = createRoot(document.getElementById('root')!);
if (/^\/api(?:\/index\.html|\/)?$/.test(window.location.pathname)) {
  root.render(<main className="min-h-screen bg-slate-50 py-8"><CustomerApi /></main>);
} else {
  import('./App.tsx').then(({ default: App }) => root.render(<App />));
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
