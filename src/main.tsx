import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { DesktopAuthBridge } from './components/DesktopAuthBridge';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseProvider } from './components/FirebaseProvider';
import { OfflineBanner } from './components/OfflineBanner';
import { initDesktopApiBaseUrl, isDesktopRuntime } from './utils/apiBase';
import { isDesktopAuthBridgePath } from './utils/desktopGoogleAuth';
import './index.css';

const PRELOAD_RELOAD_FLAG = 'post_preload_reloaded_once_v1';
const DESKTOP_INIT_TIMEOUT_MS = 2500;

const isDesktopAuthRoute =
  typeof window !== 'undefined' && isDesktopAuthBridgePath(window.location.pathname);

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      if (!window.sessionStorage.getItem(PRELOAD_RELOAD_FLAG)) {
        window.sessionStorage.setItem(PRELOAD_RELOAD_FLAG, '1');
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // Ignore sessionStorage access errors in restricted iframes
    }
  });
}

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

function renderFatalFallback(rootEl: HTMLElement, detail: string): void {
  rootEl.textContent = '';
  const wrapper = document.createElement('div');
  wrapper.dir = 'rtl';
  wrapper.className =
    'min-h-screen flex items-center justify-center bg-[#F6F6F5] dark:bg-[#18181B] text-[#18181B] dark:text-white p-6';

  const card = document.createElement('div');
  card.className =
    'max-w-md w-full bg-[#FFFFFF] dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2A2A32] p-6 space-y-3';

  const title = document.createElement('h1');
  title.className = 'text-sm font-extrabold text-[#F40009]';
  title.textContent = 'تعذر تحميل واجهة POST';

  const desc = document.createElement('p');
  desc.className = 'text-xs leading-relaxed text-[#52525B] dark:text-[#A1A1AA]';
  desc.textContent = detail;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className =
    'h-8 px-3 text-xs font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none cursor-pointer';
  btn.textContent = 'إعادة المحاولة';
  btn.onclick = () => window.location.reload();

  card.append(title, desc, btn);
  wrapper.append(card);
  rootEl.append(wrapper);
}

async function initDesktopWithTimeout(): Promise<void> {
  await Promise.race([
    initDesktopApiBaseUrl(),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, DESKTOP_INIT_TIMEOUT_MS);
    }),
  ]);
}

async function bootstrap(): Promise<void> {
  const rootEl = document.getElementById('root');
  if (!rootEl) return;

  try {
    if (isDesktopAuthRoute) {
      createRoot(rootEl).render(
        <ErrorBoundary>
          <DesktopAuthBridge />
        </ErrorBoundary>,
      );
      return;
    }

    if (isDesktopRuntime()) {
      await initDesktopWithTimeout();
    }

    try {
      window.sessionStorage.removeItem(PRELOAD_RELOAD_FLAG);
    } catch {
      // Ignore restricted sessionStorage
    }

    createRoot(rootEl).render(
      <ErrorBoundary>
        <FirebaseProvider>
          <App />
          <OfflineBanner />
        </FirebaseProvider>
      </ErrorBoundary>,
    );
  } catch (err) {
    const msg =
      err instanceof Error && err.message
        ? err.message.slice(0, 180)
        : 'حدث خطأ غير متوقع أثناء تهيئة التطبيق.';
    renderFatalFallback(rootEl, msg);
  }
}

void bootstrap();
