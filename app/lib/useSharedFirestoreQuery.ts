"use client";

import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase";
import { onSnapshot, Query, QueryDocumentSnapshot } from "firebase/firestore";

export type SharedQueryState<T> = {
  data: T[];
  loading: boolean;
  error: Error | null;
  fromCache: boolean;
  hasPendingWrites: boolean;
  lastDocument: QueryDocumentSnapshot | null;
};

type CacheEntry = {
  state: SharedQueryState<unknown>;
  listeners: Set<(state: SharedQueryState<unknown>) => void>;
  unsubscribe?: () => void;
  refs: number;
  touched: number;
  initialized?: boolean;
  rows?: Map<string, unknown>;
};

const cache = new Map<string, CacheEntry>();
const emptyState = <T,>(): SharedQueryState<T> => ({
  data: [],
  loading: true,
  error: null,
  fromCache: true,
  hasPendingWrites: false,
  lastDocument: null,
});

function trimCache() {
  if (cache.size <= 24) return;

  const inactiveEntries = Array.from(cache.entries())
    .filter(([, entry]) => entry.refs === 0 && !entry.unsubscribe)
    .sort(([, a], [, b]) => a.touched - b.touched);

  for (const [key] of inactiveEntries) {
    cache.delete(key);
    if (cache.size <= 24) break;
  }
}

/** Sdílí jeden Firestore listener a poslední snapshot mezi obrazovkami. */
export function useSharedFirestoreQuery<T = Record<string, unknown>>(
  queryKey: string,
  source: Query,
  enabled = true,
): SharedQueryState<T> {
  const signedOutState = useMemo(() => emptyState<T>(), []);
  const [authUid, setAuthUid] = useState<string | null>(auth.currentUser?.uid || null);
  useEffect(() => onAuthStateChanged(auth, user => setAuthUid(user?.uid || null)), []);
  const cacheKey = `${authUid || "signed-out"}:${queryKey}`;
  const [local, setLocal] = useState<{ key: string; state: SharedQueryState<T> }>(() => ({
    key: cacheKey,
    state: (cache.get(cacheKey)?.state as SharedQueryState<T>) || emptyState<T>(),
  }));

  const state =
    local.key === cacheKey
      ? local.state
      : (cache.get(cacheKey)?.state as SharedQueryState<T>) || emptyState<T>();

  useEffect(() => {
    if (!authUid || !enabled) return;
    let entry = cache.get(cacheKey);

    if (!entry) {
      entry = {
        state: emptyState<unknown>(),
        listeners: new Set(),
        refs: 0,
        touched: Date.now(),
      };
      cache.set(cacheKey, entry);
    }

    const current = entry;
    current.refs += 1;
    current.touched = Date.now();

    let active = true;
    const notify = (next: SharedQueryState<unknown>) => {
      if (!active) return;
      setLocal({ key: cacheKey, state: next as SharedQueryState<T> });
    };

    current.listeners.add(notify);
    setLocal({ key: cacheKey, state: current.state as SharedQueryState<T> });

    if (!current.unsubscribe) {
      current.unsubscribe = onSnapshot(
        source,
        { includeMetadataChanges: true },
        snapshot => {
          // Preserve row identities on metadata-only snapshots. On reconnect the
          // first snapshot must still replace the cached data.
          const changed = !current.initialized || snapshot.docChanges().length > 0;
          let data = current.state.data as T[];
          if (changed) {
            const changedIds = new Set(snapshot.docChanges().map(change => change.doc.id));
            const previous = current.initialized ? current.rows : undefined;
            const rows = new Map<string, unknown>();
            data = snapshot.docs.flatMap(item => {
              const value = item.data();
              if (value.deleting === true) return [];
              const row = previous?.has(item.id) && !changedIds.has(item.id)
                ? previous.get(item.id) as T : { ...value, id: item.id } as T;
              rows.set(item.id, row);
              return [row];
            });
            current.rows = rows;
          }
          current.initialized = true;
          const next: SharedQueryState<T> = {
            data,
            loading: false,
            error: null,
            fromCache: snapshot.metadata.fromCache,
            hasPendingWrites: snapshot.metadata.hasPendingWrites,
            lastDocument: snapshot.docs.length
              ? snapshot.docs[snapshot.docs.length - 1]
              : null,
          };

          if (!changed && !current.state.loading && !current.state.error && current.state.fromCache === next.fromCache && current.state.hasPendingWrites === next.hasPendingWrites) return;
          current.state = next as SharedQueryState<unknown>;
          current.touched = Date.now();
          current.listeners.forEach(listener => listener(current.state));
        },
        error => {
          // Permission failures must not keep displaying protected data from a
          // previous authorized snapshot. Temporary transport failures retain it.
          const denied=error.code==="permission-denied"||error.code==="unauthenticated";
          if(denied){current.rows=undefined;current.initialized=false;}
          const next = { ...(denied?emptyState<unknown>():current.state), loading: false, error };
          current.state = next;
          current.listeners.forEach(listener => listener(next));
        }
      );
    }

    return () => {
      active = false;
      current.listeners.delete(notify);
      current.refs = Math.max(0, current.refs - 1);

      if (current.refs === 0) {
        current.unsubscribe?.();
        current.unsubscribe = undefined;
        current.initialized = false;
      }

      trimCache();
    };
  }, [cacheKey, source, authUid, enabled]);

  return authUid && enabled ? state : signedOutState;
}
