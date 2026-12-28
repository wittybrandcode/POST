import React from 'react';
import {
  type BackdropItem,
  type BackdropPool,
  type BackdropPreferences,
  type RotationIntervalSec,
  type RotationMode,
  STUDIO_BACKDROPS,
  getBackdropById,
  getSafeExternalHttpsUrl,
  loadBackdropPrefs,
  pickAdjacentBackdropId,
  pickNextOnOpenBackdropId,
  saveBackdropPrefs,
} from '../../utils/studioBackdrop';
import { resolveApiUrl } from '../../utils/apiBase';

interface DailyBackdropsResponse {
  items?: unknown;
}

function parseRemoteItems(payload: unknown): BackdropItem[] {
  if (!payload || typeof payload !== 'object') return [];
  const rawItems = (payload as DailyBackdropsResponse).items;
  if (!Array.isArray(rawItems)) return [];
  const valid: BackdropItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<BackdropItem>;
    if (
      typeof item.id !== 'string' ||
      typeof item.titleAr !== 'string' ||
      item.kind !== 'photo' ||
      !getSafeExternalHttpsUrl(item.imageUrl)
    ) {
      continue;
    }
    valid.push({
      id: item.id,
      titleAr: item.titleAr,
      kind: 'photo',
      imageUrl: getSafeExternalHttpsUrl(item.imageUrl) ?? undefined,
      pageUrl: getSafeExternalHttpsUrl(item.pageUrl) ?? undefined,
      photographer:
        typeof item.photographer === 'string' ? item.photographer : undefined,
      license: typeof item.license === 'string' ? item.license : undefined,
      sourceLabel:
        typeof item.sourceLabel === 'string' ? item.sourceLabel : undefined,
      sourceType:
        item.sourceType === 'bing' || item.sourceType === 'wikimedia'
          ? item.sourceType
          : undefined,
    });
  }
  return valid;
}

export function useStudioBackdrop(isActive: boolean) {
  const [remoteBackdrops, setRemoteBackdrops] = React.useState<BackdropItem[]>([]);
  const [remoteLoading, setRemoteLoading] = React.useState(false);
  const remoteRef = React.useRef<BackdropItem[]>([]);
  remoteRef.current = remoteBackdrops;

  const [prefs, setPrefs] = React.useState<BackdropPreferences>(() => {
    const loaded = loadBackdropPrefs();
    if (loaded.rotationMode === 'on_open' && !loaded.paused) {
      const rotatedId = pickNextOnOpenBackdropId(loaded.activeId, loaded.pool);
      const next = { ...loaded, activeId: rotatedId };
      saveBackdropPrefs(next);
      return next;
    }
    return loaded;
  });

  const loadRemoteBackdrops = React.useCallback(
    async (forceRefresh = false, signal?: AbortSignal) => {
      setRemoteLoading(true);
      try {
        const res = await fetch(
          resolveApiUrl(
            forceRefresh
              ? '/api/studio/backdrops?refresh=1'
              : '/api/studio/backdrops',
          ),
          { signal },
        );
        if (!res.ok) return;
        const data = (await res.json()) as unknown;
        const items = parseRemoteItems(data);
        if (items.length > 0) {
          setRemoteBackdrops(items);
        }
      } catch {
        // Offline or network blocked: fall back silently to local studio assets
      } finally {
        if (!signal?.aborted) setRemoteLoading(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    void loadRemoteBackdrops(false, controller.signal);
    return () => controller.abort();
  }, [loadRemoteBackdrops]);

  React.useEffect(() => {
    saveBackdropPrefs(prefs);
  }, [prefs]);

  React.useEffect(() => {
    if (!isActive || prefs.rotationMode !== 'interval' || prefs.paused) {
      return;
    }
    const ms = Math.max(5000, prefs.intervalSec * 1000);
    const id = window.setInterval(() => {
      setPrefs((prev) => {
        if (prev.rotationMode !== 'interval' || prev.paused) return prev;
        return {
          ...prev,
          activeId: pickAdjacentBackdropId(
            prev.activeId,
            prev.pool,
            1,
            remoteRef.current,
          ),
        };
      });
    }, ms);
    return () => window.clearInterval(id);
  }, [isActive, prefs.rotationMode, prefs.intervalSec, prefs.paused]);

  const activeBackdrop = React.useMemo(
    () => getBackdropById(prefs.activeId, remoteBackdrops),
    [prefs.activeId, remoteBackdrops],
  );

  const fallbackLocalBackdrop = STUDIO_BACKDROPS[0];

  const selectBackdrop = React.useCallback((id: string) => {
    setPrefs((prev) => ({ ...prev, activeId: id }));
  }, []);

  const stepBackdrop = React.useCallback((step: 1 | -1) => {
    setPrefs((prev) => ({
      ...prev,
      activeId: pickAdjacentBackdropId(
        prev.activeId,
        prev.pool,
        step,
        remoteRef.current,
      ),
    }));
  }, []);

  const setPool = React.useCallback((pool: BackdropPool) => {
    setPrefs((prev) => ({ ...prev, pool }));
  }, []);

  const setRotationMode = React.useCallback((rotationMode: RotationMode) => {
    setPrefs((prev) => ({
      ...prev,
      rotationMode,
      paused: rotationMode === 'fixed' ? false : prev.paused,
    }));
  }, []);

  const setIntervalSec = React.useCallback(
    (intervalSec: RotationIntervalSec) => {
      setPrefs((prev) => ({ ...prev, intervalSec }));
    },
    [],
  );

  const togglePaused = React.useCallback(() => {
    setPrefs((prev) => ({ ...prev, paused: !prev.paused }));
  }, []);

  const setOverlayDim = React.useCallback((overlayDim: number) => {
    const clamped = Math.min(75, Math.max(0, Math.round(overlayDim)));
    setPrefs((prev) => ({ ...prev, overlayDim: clamped }));
  }, []);

  const setBlurPx = React.useCallback((blurPx: number) => {
    const clamped = Math.min(12, Math.max(0, Math.round(blurPx)));
    setPrefs((prev) => ({ ...prev, blurPx: clamped }));
  }, []);

  const refreshRemoteBackdrops = React.useCallback(() => {
    void loadRemoteBackdrops(true);
  }, [loadRemoteBackdrops]);

  return {
    prefs,
    activeBackdrop: activeBackdrop ?? fallbackLocalBackdrop,
    remoteBackdrops,
    remoteLoading,
    refreshRemoteBackdrops,
    selectBackdrop,
    stepBackdrop,
    setPool,
    setRotationMode,
    setIntervalSec,
    togglePaused,
    setOverlayDim,
    setBlurPx,
  };
}
