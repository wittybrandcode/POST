import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseProvider } from './components/FirebaseProvider';
import { OfflineBanner } from './components/OfflineBanner';
import { initDesktopApiBaseUrl, isDesktopRuntime } from './utils/apiBase';
import './index.css';

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  import.meta.env.PROD &&
  !isDesktopRuntime()
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore SW registration failures in restricted preview frames
    });
  });
}

async function bootstrap(): Promise<void> {
  if (isDesktopRuntime()) {
    await initDesktopApiBaseUrl();
  }
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
      <FirebaseProvider>
        <App />
        <OfflineBanner />
      </FirebaseProvider>
    </ErrorBoundary>,
  );
}

void bootstrap();
