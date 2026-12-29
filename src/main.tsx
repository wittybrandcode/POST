import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { DesktopAuthBridge } from './components/DesktopAuthBridge';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseProvider } from './components/FirebaseProvider';
import { OfflineBanner } from './components/OfflineBanner';
import { initDesktopApiBaseUrl, isDesktopRuntime } from './utils/apiBase';
import { isDesktopAuthBridgePath } from './utils/desktopGoogleAuth';
import './index.css';

const isDesktopAuthRoute =
  typeof window !== 'undefined' && isDesktopAuthBridgePath(window.location.pathname);

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  import.meta.env.PROD &&
  !isDesktopRuntime() &&
  !isDesktopAuthRoute
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore SW registration failures in restricted preview frames
    });
  });
}

async function bootstrap(): Promise<void> {
  if (isDesktopAuthRoute) {
    createRoot(document.getElementById('root')!).render(
      <ErrorBoundary>
        <DesktopAuthBridge />
      </ErrorBoundary>,
    );
    return;
  }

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
