import React from 'react';
import {
  createAppUpdaterController,
  createRuntimeTauriUpdaterBridge,
  type AppUpdaterController,
  type AppUpdaterState,
  type UpdateStatus,
} from '../utils/appUpdater';
import { isDesktopRuntime } from '../utils/apiBase';

const STARTUP_CHECK_DELAY_MS = 5000;

interface AppUpdaterContextValue {
  state: AppUpdaterState;
  checkForUpdates: (options?: { silent?: boolean }) => Promise<UpdateStatus>;
  installUpdate: () => Promise<{ ok: boolean; errorAr?: string }>;
  openPrompt: () => void;
  closePrompt: () => void;
  dismissBanner: () => void;
}

const AppUpdaterContext = React.createContext<AppUpdaterContextValue | null>(null);

interface AppUpdaterProviderProps {
  children: React.ReactNode;
  onBeforeRestart: () => Promise<void>;
}

export function AppUpdaterProvider({
  children,
  onBeforeRestart,
}: AppUpdaterProviderProps) {
  const onBeforeRestartRef = React.useRef(onBeforeRestart);
  onBeforeRestartRef.current = onBeforeRestart;

  const controllerRef = React.useRef<AppUpdaterController | null>(null);
  if (!controllerRef.current) {
    const bridge = isDesktopRuntime() ? createRuntimeTauriUpdaterBridge() : null;
    controllerRef.current = createAppUpdaterController({
      bridge,
      onBeforeRestart: () => onBeforeRestartRef.current(),
    });
  }
  const controller = controllerRef.current;

  const [state, setState] = React.useState<AppUpdaterState>(() =>
    controller.getState(),
  );

  React.useEffect(() => {
    return controller.subscribe((next) => setState(next));
  }, [controller]);

  React.useEffect(() => {
    if (!state.isSupported) return;
    const timer = window.setTimeout(() => {
      void controller.checkForUpdates({ silent: true });
    }, STARTUP_CHECK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [controller, state.isSupported]);

  const value = React.useMemo<AppUpdaterContextValue>(
    () => ({
      state,
      checkForUpdates: (opts) => controller.checkForUpdates(opts),
      installUpdate: () => controller.installUpdate(),
      openPrompt: () => controller.openPrompt(),
      closePrompt: () => controller.closePrompt(),
      dismissBanner: () => controller.dismissBanner(),
    }),
    [controller, state],
  );

  return (
    <AppUpdaterContext.Provider value={value}>
      {children}
    </AppUpdaterContext.Provider>
  );
}

export function useAppUpdater(): AppUpdaterContextValue {
  const ctx = React.useContext(AppUpdaterContext);
  if (!ctx) {
    throw new Error('useAppUpdater must be used inside AppUpdaterProvider');
  }
  return ctx;
}
