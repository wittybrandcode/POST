import React from 'react';
import type { FactClaimVerification } from '../utils/factVerifier';
import {
  createLivingFactEntryFromClaim,
  exportFactLedgerEnvelope,
  loadFactLedgerFromLocalStorage,
  parseAndVerifyFactLedgerImport,
  saveFactLedgerToLocalStorage,
  type LivingFactEntry,
} from '../utils/livingFactLedger';
import {
  loadFactLedgerFromIdb,
  saveFactLedgerToIdb,
} from '../utils/indexedDbStorage';

const LEDGER_EVENT = 'post:fact-ledger-updated';

function broadcastLedgerUpdate() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LEDGER_EVENT));
  }
}

async function persistEntries(entries: LivingFactEntry[]): Promise<void> {
  saveFactLedgerToLocalStorage(entries);
  await saveFactLedgerToIdb(entries);
  broadcastLedgerUpdate();
}

export async function addClaimToLivingFactLedger(
  claim: FactClaimVerification,
): Promise<{ ok: boolean; duplicate?: boolean; entry?: LivingFactEntry }> {
  const entry = await createLivingFactEntryFromClaim(claim);
  const current = await loadMergedEntries();
  if (current.some((e) => e.id === entry.id)) {
    return { ok: true, duplicate: true, entry };
  }
  const next = [entry, ...current].slice(0, 500);
  await persistEntries(next);
  return { ok: true, duplicate: false, entry };
}

export async function loadMergedEntries(): Promise<LivingFactEntry[]> {
  const idb = await loadFactLedgerFromIdb();
  if (idb.supported && idb.entries.length > 0) {
    return idb.entries.sort((a, b) => b.verifiedAt - a.verifiedAt);
  }
  return loadFactLedgerFromLocalStorage().sort((a, b) => b.verifiedAt - a.verifiedAt);
}

/**
 * Shared reactive hook keeping the Living Fact Ledger synced across
 * ArticleIntegrityStrip, ChatComposer recall banner, and SidebarConsoleTab.
 */
export function useLivingFactLedger() {
  const [entries, setEntries] = React.useState<LivingFactEntry[]>(() =>
    loadFactLedgerFromLocalStorage(),
  );

  const refresh = React.useCallback(async () => {
    const merged = await loadMergedEntries();
    setEntries(merged);
  }, []);

  React.useEffect(() => {
    void refresh();
    if (typeof window === 'undefined') return;
    const onUpdated = () => {
      void refresh();
    };
    window.addEventListener(LEDGER_EVENT, onUpdated);
    return () => window.removeEventListener(LEDGER_EVENT, onUpdated);
  }, [refresh]);

  const removeEntry = React.useCallback(async (id: string) => {
    const current = await loadMergedEntries();
    const next = current.filter((e) => e.id !== id);
    await persistEntries(next);
    setEntries(next);
  }, []);

  const clearLedger = React.useCallback(async () => {
    await persistEntries([]);
    setEntries([]);
  }, []);

  const exportLedgerJson = React.useCallback(async () => {
    const env = await exportFactLedgerEnvelope(entries);
    if (typeof document !== 'undefined') {
      const blob = new Blob([env.jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = env.filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return env;
  }, [entries]);

  const importLedgerJson = React.useCallback(
    async (rawJson: string): Promise<{ ok: boolean; messageAr: string }> => {
      const parsed = await parseAndVerifyFactLedgerImport(rawJson);
      if (!parsed.ok) {
        return { ok: false, messageAr: parsed.errorAr };
      }
      const current = await loadMergedEntries();
      const map = new Map<string, LivingFactEntry>();
      for (const e of [...parsed.entries, ...current]) {
        const existing = map.get(e.id);
        if (!existing || e.verifiedAt > existing.verifiedAt) {
          map.set(e.id, e);
        }
      }
      const merged = Array.from(map.values())
        .sort((a, b) => b.verifiedAt - a.verifiedAt)
        .slice(0, 500);
      await persistEntries(merged);
      setEntries(merged);
      return {
        ok: true,
        messageAr: `تم استيراد والتحقق من ${parsed.entries.length} حقيقة موثّقة.`,
      };
    },
    [],
  );

  return {
    entries,
    refresh,
    addClaim: addClaimToLivingFactLedger,
    removeEntry,
    clearLedger,
    exportLedgerJson,
    importLedgerJson,
  };
}
