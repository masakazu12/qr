import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Ignore noise injected by third-party browser wallet extensions (e.g. MetaMask inpage.js) inside iframes
const isExternalExtensionNoise = (msg: string, stackOrFile: string) =>
  stackOrFile.includes('chrome-extension://') &&
  /MetaMask|window\.ethereum/i.test(`${msg} ${stackOrFile}`);

window.addEventListener(
  'unhandledrejection',
  (event) => {
    const reason = event.reason as { message?: string; stack?: string } | string | undefined;
    const msg = typeof reason === 'string' ? reason : reason?.message ?? '';
    const stack = typeof reason === 'object' && reason?.stack ? reason.stack : '';
    if (isExternalExtensionNoise(msg, stack)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);

window.addEventListener(
  'error',
  (event) => {
    const msg = event.message ?? '';
    const source = `${event.filename ?? ''} ${event.error?.stack ?? ''}`;
    if (isExternalExtensionNoise(msg, source)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);

createRoot(document.getElementById('root')!).render(<App />);
