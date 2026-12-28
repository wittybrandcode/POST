import React from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { EditorialRuleFile } from '../types/editorial';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useFirebaseAuth } from '../components/FirebaseProvider';
import { sanitizeFirestoreId } from '../utils/cloudSync';
import {
  buildCloudCustomRulePayload,
  buildCloudEditedRulePayload,
  buildCloudRulesStatePayload,
  mergeCustomRules,
  mergeEditedRules,
  RULES_CLOUD_LIMITS,
  RULES_STATE_DOC_ID,
  toCloudRuleDocId,
  type CloudCustomRulePayload,
  type CloudEditedRulePayload,
  type CloudRulesStatePayload,
} from '../utils/cloudRulesSync';

interface UseCloudRulesSyncOptions {
  customRules: EditorialRuleFile[];
  setCustomRules: React.Dispatch<React.SetStateAction<EditorialRuleFile[]>>;
  disabledRuleIds: string[];
  setDisabledRuleIds: React.Dispatch<React.SetStateAction<string[]>>;
  editedRules: Record<string, string>;
  setEditedRules: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}

export function useCloudRulesSync({
  customRules,
  setCustomRules,
  disabledRuleIds,
  setDisabledRuleIds,
  editedRules,
  setEditedRules,
}: UseCloudRulesSyncOptions) {
  const { user, authReady } = useFirebaseAuth();
  const uid = user?.uid ?? null;

  const [rulesSyncError, setRulesSyncError] = React.useState<string | null>(null);
  const lastStateSigRef = React.useRef<string>('');
  const lastStateUpdatedAtRef = React.useRef<number>(0);
  const lastCustomSigsRef = React.useRef<Map<string, string>>(new Map());
  const lastEditedSigsRef = React.useRef<Map<string, string>>(new Map());
  const editedTimestampsRef = React.useRef<Record<string, number>>({});

  const customRulesRef = React.useRef(customRules);
  customRulesRef.current = customRules;
  const disabledRuleIdsRef = React.useRef(disabledRuleIds);
  disabledRuleIdsRef.current = disabledRuleIds;
  const editedRulesRef = React.useRef(editedRules);
  editedRulesRef.current = editedRules;

  // Subscribe to disabled rules state, custom rules, and edited rule overrides
  React.useEffect(() => {
    if (!authReady || !uid) {
      setRulesSyncError(null);
      return;
    }

    const safeUid = sanitizeFirestoreId(uid, 'uid');

    const unsubState = onSnapshot(
      doc(db, 'users', safeUid, 'rules_state', RULES_STATE_DOC_ID),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<CloudRulesStatePayload>;
        const remoteTs = Number(data.clientUpdatedAt ?? 0);
        if (Array.isArray(data.disabledRuleIds) && remoteTs > lastStateUpdatedAtRef.current) {
          const clean = data.disabledRuleIds.filter((x): x is string => typeof x === 'string');
          lastStateUpdatedAtRef.current = remoteTs;
          lastStateSigRef.current = JSON.stringify(clean.slice().sort());
          setDisabledRuleIds(clean);
        }
      },
      (err) => {
        setRulesSyncError('تعذر مزامنة حالة تفعيل وثائق الدستور.');
        try {
          handleFirestoreError(err, OperationType.GET, `users/${safeUid}/rules_state/${RULES_STATE_DOC_ID}`);
        } catch {
          // Structured error logged
        }
      },
    );

    const unsubCustom = onSnapshot(
      query(
        collection(db, 'users', safeUid, 'custom_rules'),
        where('ownerId', '==', safeUid),
        limit(RULES_CLOUD_LIMITS.customRulesListLimit),
      ),
      (snap) => {
        const remote: CloudCustomRulePayload[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as Partial<CloudCustomRulePayload>;
          if (d && d.id && d.filename && typeof d.content === 'string') {
            remote.push(d as CloudCustomRulePayload);
            lastCustomSigsRef.current.set(
              d.originalRuleId || d.id,
              `${d.clientUpdatedAt ?? 0}:${d.content.length}:${d.enabled ? 1 : 0}`,
            );
          }
        });
        if (remote.length > 0) {
          setCustomRules((prev) => mergeCustomRules(prev, remote));
        }
      },
      (err) => {
        setRulesSyncError('تعذر مزامنة القواعد المخصصة.');
        try {
          handleFirestoreError(err, OperationType.LIST, `users/${safeUid}/custom_rules`);
        } catch {
          // Structured error logged
        }
      },
    );

    const unsubEdited = onSnapshot(
      query(
        collection(db, 'users', safeUid, 'edited_rules'),
        where('ownerId', '==', safeUid),
        limit(RULES_CLOUD_LIMITS.editedRulesListLimit),
      ),
      (snap) => {
        const remote: CloudEditedRulePayload[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as Partial<CloudEditedRulePayload>;
          if (d && d.id && d.originalRuleId && typeof d.content === 'string') {
            remote.push(d as CloudEditedRulePayload);
            lastEditedSigsRef.current.set(
              d.originalRuleId,
              `${d.content.length}:${d.content.slice(0, 64)}`,
            );
          }
        });
        if (remote.length > 0) {
          setEditedRules((prev) => {
            const merged = mergeEditedRules(prev, editedTimestampsRef.current, remote);
            editedTimestampsRef.current = merged.timestamps;
            return merged.edited;
          });
        }
      },
      (err) => {
        setRulesSyncError('تعذر مزامنة تعديلات نصوص الدستور.');
        try {
          handleFirestoreError(err, OperationType.LIST, `users/${safeUid}/edited_rules`);
        } catch {
          // Structured error logged
        }
      },
    );

    return () => {
      unsubState();
      unsubCustom();
      unsubEdited();
    };
  }, [authReady, setCustomRules, setDisabledRuleIds, setEditedRules, uid]);

  const pushRulesToCloud = React.useCallback(async () => {
    if (!uid) return;
    const safeUid = sanitizeFirestoreId(uid, 'uid');
    const now = Date.now();

    try {
      // 1. Disabled rule IDs state doc
      const stateSortedSig = JSON.stringify(disabledRuleIdsRef.current.slice().sort());
      if (stateSortedSig !== lastStateSigRef.current) {
        const stateRef = doc(db, 'users', safeUid, 'rules_state', RULES_STATE_DOC_ID);
        const existingSnap = await getDoc(stateRef);
        const payload = buildCloudRulesStatePayload(safeUid, disabledRuleIdsRef.current, now);
        if (!existingSnap.exists()) {
          await setDoc(stateRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(stateRef, {
            disabledRuleIds: payload.disabledRuleIds,
            clientUpdatedAt: payload.clientUpdatedAt,
            updatedAt: serverTimestamp(),
          });
        }
        lastStateSigRef.current = stateSortedSig;
        lastStateUpdatedAtRef.current = now;
      }

      // 2. Custom rules subcollection (only changed docs)
      for (const rule of customRulesRef.current.slice(0, RULES_CLOUD_LIMITS.customRulesListLimit)) {
        const sig = `${rule.updatedAt ?? 0}:${rule.content.length}:${rule.enabled ? 1 : 0}`;
        if (lastCustomSigsRef.current.get(rule.id) === sig) continue;
        const payload = buildCloudCustomRulePayload(safeUid, rule);
        const ref = doc(db, 'users', safeUid, 'custom_rules', payload.id);
        const existingSnap = await getDoc(ref);
        if (!existingSnap.exists()) {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            filename: payload.filename,
            relativePath: payload.relativePath,
            layerId: payload.layerId,
            layerLabel: payload.layerLabel,
            priority: payload.priority,
            title: payload.title,
            content: payload.content,
            enabled: payload.enabled,
            clientUpdatedAt: payload.clientUpdatedAt,
            updatedAt: serverTimestamp(),
          });
        }
        lastCustomSigsRef.current.set(rule.id, sig);
      }

      // 3. Edited base rules subcollection (only changed docs)
      const entries = Object.entries(editedRulesRef.current).slice(
        0,
        RULES_CLOUD_LIMITS.editedRulesListLimit,
      );
      for (const [ruleId, content] of entries) {
        const sig = `${content.length}:${content.slice(0, 64)}`;
        if (lastEditedSigsRef.current.get(ruleId) === sig) continue;
        const ts = now;
        const payload = buildCloudEditedRulePayload(safeUid, ruleId, content, ts);
        const ref = doc(db, 'users', safeUid, 'edited_rules', payload.id);
        const existingSnap = await getDoc(ref);
        if (!existingSnap.exists()) {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            content: payload.content,
            clientUpdatedAt: payload.clientUpdatedAt,
            updatedAt: serverTimestamp(),
          });
        }
        editedTimestampsRef.current[ruleId] = ts;
        lastEditedSigsRef.current.set(ruleId, sig);
      }

      setRulesSyncError(null);
    } catch (err) {
      setRulesSyncError('تعذر رفع بعض تعديلات الدستور للسحابة.');
      try {
        handleFirestoreError(err, OperationType.WRITE, `users/${safeUid}/rules_state`);
      } catch {
        // Structured error logged
      }
    }
  }, [uid]);

  // Debounced auto-sync when rules change
  React.useEffect(() => {
    if (!authReady || !uid) return;
    const timer = window.setTimeout(() => {
      void pushRulesToCloud();
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [authReady, customRules, disabledRuleIds, editedRules, pushRulesToCloud, uid]);

  const deleteCloudCustomRule = React.useCallback(
    async (ruleId: string) => {
      if (!uid) return;
      const safeUid = sanitizeFirestoreId(uid, 'uid');
      const docId = toCloudRuleDocId(ruleId);
      try {
        await deleteDoc(doc(db, 'users', safeUid, 'custom_rules', docId));
        lastCustomSigsRef.current.delete(ruleId);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.DELETE, `users/${safeUid}/custom_rules/${docId}`);
        } catch {
          // Logged
        }
      }
    },
    [uid],
  );

  const deleteCloudEditedRule = React.useCallback(
    async (ruleId: string) => {
      if (!uid) return;
      const safeUid = sanitizeFirestoreId(uid, 'uid');
      const docId = toCloudRuleDocId(ruleId);
      try {
        await deleteDoc(doc(db, 'users', safeUid, 'edited_rules', docId));
        lastEditedSigsRef.current.delete(ruleId);
        delete editedTimestampsRef.current[ruleId];
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.DELETE, `users/${safeUid}/edited_rules/${docId}`);
        } catch {
          // Logged
        }
      }
    },
    [uid],
  );

  const resetCloudRuleOverrides = React.useCallback(async () => {
    if (!uid) return;
    const safeUid = sanitizeFirestoreId(uid, 'uid');
    try {
      const snap = await getDocs(
        query(
          collection(db, 'users', safeUid, 'edited_rules'),
          where('ownerId', '==', safeUid),
          limit(RULES_CLOUD_LIMITS.editedRulesListLimit),
        ),
      );
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      lastEditedSigsRef.current.clear();
      editedTimestampsRef.current = {};
      await pushRulesToCloud();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `users/${safeUid}/edited_rules`);
      } catch {
        // Logged
      }
    }
  }, [pushRulesToCloud, uid]);

  return {
    rulesSyncError,
    syncRulesNow: pushRulesToCloud,
    deleteCloudCustomRule,
    deleteCloudEditedRule,
    resetCloudRuleOverrides,
  };
}
