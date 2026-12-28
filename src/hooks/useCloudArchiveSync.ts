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
import type { ChatSession } from '../types/editorial';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useFirebaseAuth } from '../components/FirebaseProvider';
import {
  buildCloudMessagePayload,
  buildCloudSessionPayload,
  clampString,
  CLOUD_LIMITS,
  cloudMessageToLocal,
  mergeLocalAndCloudSessions,
  sanitizeFirestoreId,
  type CloudMessagePayload,
  type CloudSessionPayload,
} from '../utils/cloudSync';

export type CloudSyncState = 'offline' | 'connecting' | 'synced' | 'syncing' | 'error';

interface UseCloudArchiveSyncOptions {
  sessions: ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
  isStreaming: boolean;
}

export function useCloudArchiveSync({
  sessions,
  setSessions,
  isStreaming,
}: UseCloudArchiveSyncOptions) {
  const { user, authReady } = useFirebaseAuth();
  const [syncState, setSyncState] = React.useState<CloudSyncState>('offline');
  const [lastSyncedAt, setLastSyncedAt] = React.useState<number | null>(null);
  const [syncError, setSyncError] = React.useState<string | null>(null);

  const sessionsRef = React.useRef<ChatSession[]>(sessions);
  sessionsRef.current = sessions;

  const lastUploadedSignatureRef = React.useRef<Map<string, string>>(new Map());
  const loadingMessagesSetRef = React.useRef<Set<string>>(new Set());
  const uid = user?.uid ?? null;

  // Ensure owner profile exists once after sign-in
  React.useEffect(() => {
    if (!authReady || !uid || !user) {
      setSyncState('offline');
      setSyncError(null);
      return;
    }

    let cancelled = false;
    const ensureProfile = async () => {
      const safeUid = sanitizeFirestoreId(uid, 'uid');
      const profilePath = `users/${safeUid}`;
      try {
        const ref = doc(db, 'users', safeUid);
        const snap = await getDoc(ref);
        if (cancelled) return;
        const email = clampString(user.email, CLOUD_LIMITS.emailMax);
        if (!email) return;

        if (!snap.exists()) {
          await setDoc(ref, {
            ownerId: safeUid,
            email,
            displayName: clampString(user.displayName, CLOUD_LIMITS.displayNameMax),
            photoUrl: clampString(user.photoURL, CLOUD_LIMITS.photoUrlMax),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            displayName: clampString(user.displayName, CLOUD_LIMITS.displayNameMax),
            photoUrl: clampString(user.photoURL, CLOUD_LIMITS.photoUrlMax),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        if (!cancelled) {
          setSyncState('error');
          setSyncError('تعذر تهيئة الملف الشخصي السحابي.');
        }
        handleFirestoreError(err, OperationType.WRITE, profilePath);
      }
    };

    void ensureProfile().catch(() => {
      // Structured error already logged inside handleFirestoreError
    });

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, user]);

  // Live bounded listener on user's archived sessions (read-only inside callback)
  React.useEffect(() => {
    if (!authReady || !uid) {
      return;
    }

    const safeUid = sanitizeFirestoreId(uid, 'uid');
    const path = `users/${safeUid}/sessions`;
    setSyncState('connecting');

    const sessionsQuery = query(
      collection(db, 'users', safeUid, 'sessions'),
      where('ownerId', '==', safeUid),
      limit(CLOUD_LIMITS.sessionsListLimit),
    );

    const unsubscribe = onSnapshot(
      sessionsQuery,
      (snapshot) => {
        const remoteSessions: CloudSessionPayload[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Partial<CloudSessionPayload>;
          if (data && data.id && data.title && data.mode) {
            remoteSessions.push({
              ownerId: data.ownerId ?? safeUid,
              id: data.id,
              title: data.title,
              mode: data.mode,
              angle: data.angle,
              customAngle: data.customAngle,
              articleFormat: data.articleFormat,
              messageCount: Number(data.messageCount ?? 0),
              lastPreview: String(data.lastPreview ?? ''),
              clientCreatedAt: Number(data.clientCreatedAt ?? Date.now()),
              clientUpdatedAt: Number(data.clientUpdatedAt ?? Date.now()),
            });
          }
        });

        setSessions((prev) => mergeLocalAndCloudSessions(prev, remoteSessions));
        setSyncState('synced');
        setSyncError(null);
        setLastSyncedAt(Date.now());
      },
      (err) => {
        setSyncState('error');
        setSyncError('تعذر مزامنة قائمة الجلسات السحابية.');
        try {
          handleFirestoreError(err, OperationType.LIST, path);
        } catch {
          // Logged with structured JSON context
        }
      },
    );

    return unsubscribe;
  }, [authReady, setSessions, uid]);

  const uploadSessionToCloud = React.useCallback(
    async (session: ChatSession): Promise<void> => {
      if (!uid) return;
      const safeUid = sanitizeFirestoreId(uid, 'uid');
      const safeSessionId = sanitizeFirestoreId(session.id, 'sess');
      const sessionPath = `users/${safeUid}/sessions/${safeSessionId}`;

      try {
        const sessionRef = doc(db, 'users', safeUid, 'sessions', safeSessionId);
        const existingSnap = await getDoc(sessionRef);
        const sessionPayload = buildCloudSessionPayload(safeUid, session);

        if (!existingSnap.exists()) {
          await setDoc(sessionRef, {
            ...sessionPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(sessionRef, {
            title: sessionPayload.title,
            mode: sessionPayload.mode,
            angle: sessionPayload.angle ?? '',
            customAngle: sessionPayload.customAngle ?? '',
            articleFormat: sessionPayload.articleFormat ?? 'clean',
            messageCount: sessionPayload.messageCount,
            lastPreview: sessionPayload.lastPreview,
            clientUpdatedAt: sessionPayload.clientUpdatedAt,
            updatedAt: serverTimestamp(),
          });
        }

        // Fetch existing message IDs when updating an existing session so we
        // never overwrite immutable fields (createdAt, ownerId, id, sessionId).
        const existingMessageIds = new Set<string>();
        if (existingSnap.exists()) {
          const existingMsgsSnap = await getDocs(
            query(
              collection(db, 'users', safeUid, 'sessions', safeSessionId, 'messages'),
              where('ownerId', '==', safeUid),
              limit(CLOUD_LIMITS.messagesListLimit),
            ),
          );
          existingMsgsSnap.forEach((d) => existingMessageIds.add(d.id));
        }

        // Write messages in safe bounded batches (<= 40 per batch)
        const recentMessages = session.messages.slice(-CLOUD_LIMITS.messagesListLimit);
        for (let i = 0; i < recentMessages.length; i += 40) {
          const slice = recentMessages.slice(i, i + 40);
          const batch = writeBatch(db);
          for (const msg of slice) {
            const safeMsgId = sanitizeFirestoreId(msg.id, 'msg');
            const msgRef = doc(
              db,
              'users',
              safeUid,
              'sessions',
              safeSessionId,
              'messages',
              safeMsgId,
            );
            const msgPayload = buildCloudMessagePayload(safeUid, safeSessionId, msg);
            if (!existingMessageIds.has(safeMsgId)) {
              batch.set(msgRef, {
                ...msgPayload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              const updateFields: Record<string, unknown> = {
                text: msgPayload.text,
                updatedAt: serverTimestamp(),
              };
              if (msgPayload.mode !== undefined) updateFields.mode = msgPayload.mode;
              if (msgPayload.angle !== undefined) updateFields.angle = msgPayload.angle;
              if (msgPayload.customAngle !== undefined) {
                updateFields.customAngle = msgPayload.customAngle;
              }
              if (msgPayload.articleFormat !== undefined) {
                updateFields.articleFormat = msgPayload.articleFormat;
              }
              if (msgPayload.provider !== undefined) {
                updateFields.provider = msgPayload.provider;
              }
              if (msgPayload.model !== undefined) updateFields.model = msgPayload.model;
              if (typeof msgPayload.webSearchEnabled === 'boolean') {
                updateFields.webSearchEnabled = msgPayload.webSearchEnabled;
              }
              if (msgPayload.error !== undefined) updateFields.error = msgPayload.error;
              if (msgPayload.attachmentNames !== undefined) {
                updateFields.attachmentNames = msgPayload.attachmentNames;
              }
              batch.update(msgRef, updateFields);
            }
          }
          await batch.commit();
        }
      } catch (err) {
        setSyncState('error');
        setSyncError('فشل رفع بعض الجلسات إلى السحابة.');
        handleFirestoreError(err, OperationType.WRITE, sessionPath);
      }
    },
    [uid],
  );

  // Manual full archive push (uploads all local sessions with messages)
  const syncNow = React.useCallback(async () => {
    if (!uid) return;
    setSyncState('syncing');
    setSyncError(null);
    try {
      const localList = sessionsRef.current.filter((s) => s.messages.length > 0);
      for (const session of localList.slice(0, CLOUD_LIMITS.sessionsListLimit)) {
        await uploadSessionToCloud(session);
        lastUploadedSignatureRef.current.set(
          session.id,
          `${session.updatedAt}:${session.messages.length}:${session.title}`,
        );
      }
      setSyncState('synced');
      setLastSyncedAt(Date.now());
    } catch {
      setSyncState('error');
    }
  }, [uid, uploadSessionToCloud]);

  // Debounced background sync when sessions finish changing (never during streaming!)
  React.useEffect(() => {
    if (!authReady || !uid || isStreaming) return;
    const timer = window.setTimeout(() => {
      const candidates = sessionsRef.current.filter((session) => {
        if (session.messages.length === 0) return false;
        const sig = `${session.updatedAt}:${session.messages.length}:${session.title}`;
        return lastUploadedSignatureRef.current.get(session.id) !== sig;
      });
      if (candidates.length === 0) return;

      setSyncState('syncing');
      void (async () => {
        try {
          for (const session of candidates.slice(0, 5)) {
            await uploadSessionToCloud(session);
            lastUploadedSignatureRef.current.set(
              session.id,
              `${session.updatedAt}:${session.messages.length}:${session.title}`,
            );
          }
          setSyncState('synced');
          setLastSyncedAt(Date.now());
        } catch {
          setSyncState('error');
        }
      })();
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [authReady, isStreaming, sessions, uid, uploadSessionToCloud]);

  // Fetch messages on demand for a cloud-synced session whose messages aren't hydrated locally
  const hydrateCloudSessionMessages = React.useCallback(
    async (sessionId: string) => {
      if (!uid) return;
      const existing = sessionsRef.current.find((s) => s.id === sessionId);
      if (existing && existing.messages.length > 0) return;
      if (loadingMessagesSetRef.current.has(sessionId)) return;

      loadingMessagesSetRef.current.add(sessionId);
      const safeUid = sanitizeFirestoreId(uid, 'uid');
      const safeSessionId = sanitizeFirestoreId(sessionId, 'sess');
      const messagesPath = `users/${safeUid}/sessions/${safeSessionId}/messages`;

      try {
        const q = query(
          collection(db, 'users', safeUid, 'sessions', safeSessionId, 'messages'),
          where('ownerId', '==', safeUid),
          limit(CLOUD_LIMITS.messagesListLimit),
        );
        const snap = await getDocs(q);
        const loaded = snap.docs
          .map((d) => cloudMessageToLocal(d.data() as CloudMessagePayload))
          .sort((a, b) => a.createdAt - b.createdAt);

        if (loaded.length > 0) {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === sessionId && s.messages.length === 0
                ? { ...s, messages: loaded }
                : s,
            ),
          );
          const hydrated = sessionsRef.current.find((s) => s.id === sessionId);
          if (hydrated) {
            lastUploadedSignatureRef.current.set(
              sessionId,
              `${hydrated.updatedAt}:${loaded.length}:${hydrated.title}`,
            );
          }
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.LIST, messagesPath);
        } catch {
          // Structured error logged
        }
      } finally {
        loadingMessagesSetRef.current.delete(sessionId);
      }
    },
    [setSessions, uid],
  );

  // Delete session + its messages subcollection from Firestore
  const deleteCloudSession = React.useCallback(
    async (sessionId: string) => {
      if (!uid) return;
      const safeUid = sanitizeFirestoreId(uid, 'uid');
      const safeSessionId = sanitizeFirestoreId(sessionId, 'sess');
      const sessionPath = `users/${safeUid}/sessions/${safeSessionId}`;

      try {
        const messagesSnap = await getDocs(
          query(
            collection(db, 'users', safeUid, 'sessions', safeSessionId, 'messages'),
            where('ownerId', '==', safeUid),
            limit(CLOUD_LIMITS.messagesListLimit),
          ),
        );
        if (!messagesSnap.empty) {
          const batch = writeBatch(db);
          messagesSnap.docs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
        await deleteDoc(doc(db, 'users', safeUid, 'sessions', safeSessionId));
        lastUploadedSignatureRef.current.delete(sessionId);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.DELETE, sessionPath);
        } catch {
          // Structured error logged
        }
      }
    },
    [uid],
  );

  return {
    syncState,
    lastSyncedAt,
    syncError,
    isSignedIn: Boolean(uid),
    syncNow,
    hydrateCloudSessionMessages,
    deleteCloudSession,
  };
}
