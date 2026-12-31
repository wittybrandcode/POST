import { isDesktopRuntime } from './apiBase';
import { getTauriInvoke } from './workspace-storage/tauriBridgeRuntime';

export const DEFAULT_CLOSE_FLUSH_TIMEOUT_MS = 2500;

export interface CloseRequestEventLike {
  preventDefault(): void;
}

export interface SafeCloseHandlerOptions {
  hasPendingWrites(): boolean;
  flushWrites(): Promise<void> | void;
  destroyWindow(): Promise<void> | void;
  fallbackClose(): Promise<void> | void;
  timeoutMs?: number;
}

function withTimeout(promise: Promise<void>, timeoutMs: number): Promise<void> {
  if (timeoutMs <= 0) return promise;
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      resolve();
    }, timeoutMs);
    promise.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Coordinates safe native window closing for Tauri v2 desktop apps:
 * - Returns immediately when there are no unsaved writes.
 * - Otherwise flushes within a bounded timeout, calls `destroyWindow`,
 *   falls back to `post_close_main_window` if `destroyWindow` throws,
 *   and always releases the in-flight lock in `finally`.
 */
export function createSafeCloseHandler(options: SafeCloseHandlerOptions) {
  const {
    hasPendingWrites,
    flushWrites,
    destroyWindow,
    fallbackClose,
    timeoutMs = DEFAULT_CLOSE_FLUSH_TIMEOUT_MS,
  } = options;

  let closingInFlight = false;

  return async (event: CloseRequestEventLike): Promise<void> => {
    if (!hasPendingWrites()) {
      return;
    }

    event.preventDefault();
    if (closingInFlight) {
      return;
    }

    closingInFlight = true;
    try {
      try {
        await withTimeout(Promise.resolve(flushWrites()), timeoutMs);
      } catch {
        // Proceed to closing even if a write failed so the OS close button never hangs
      }

      try {
        await destroyWindow();
      } catch {
        await fallbackClose();
      }
    } finally {
      closingInFlight = false;
    }
  };
}

interface GlobalTauriWindowApi extends Window {
  __TAURI__?: {
    window?: {
      getCurrentWindow?: () => {
        onCloseRequested?: (
          cb: (event: CloseRequestEventLike) => void | Promise<void>,
        ) => Promise<() => void>;
        destroy?: () => Promise<void>;
      };
    };
  };
}

/**
 * Registers safe native close protection on Tauri v2 desktop builds without
 * adding `@tauri-apps/api` to web bundles. Returns an async cleanup function.
 */
export function registerDesktopCloseGuard(options: {
  hasPendingWrites(): boolean;
  flushWrites(): Promise<void>;
  timeoutMs?: number;
}): () => void {
  if (!isDesktopRuntime() || typeof window === 'undefined') {
    return () => {};
  }

  const getCurrentWindow = (window as GlobalTauriWindowApi).__TAURI__?.window
    ?.getCurrentWindow;
  if (typeof getCurrentWindow !== 'function') {
    return () => {};
  }

  let disposed = false;
  let unlisten: (() => void) | null = null;

  try {
    const appWindow = getCurrentWindow();
    if (typeof appWindow?.onCloseRequested !== 'function') {
      return () => {};
    }

    const invoke = getTauriInvoke();
    const handler = createSafeCloseHandler({
      hasPendingWrites: options.hasPendingWrites,
      flushWrites: options.flushWrites,
      timeoutMs: options.timeoutMs,
      destroyWindow: async () => {
        if (typeof appWindow.destroy === 'function') {
          await appWindow.destroy();
        } else if (invoke) {
          await invoke('post_close_main_window');
        }
      },
      fallbackClose: async () => {
        if (invoke) {
          await invoke('post_close_main_window');
        }
      },
    });

    void appWindow
      .onCloseRequested((event) => {
        void handler(event);
      })
      .then((fn) => {
        if (disposed) {
          try {
            fn();
          } catch {
            // Ignore cleanup errors
          }
          return;
        }
        unlisten = fn;
      })
      .catch(() => {
        // Ignore if listener permission is unavailable in non-standard shell
      });
  } catch {
    return () => {};
  }

  return () => {
    disposed = true;
    if (unlisten) {
      try {
        unlisten();
      } catch {
        // Ignore cleanup errors
      }
      unlisten = null;
    }
  };
}
