"use client";
import {useSyncExternalStore} from "react";
import {onAuthStateChanged} from "firebase/auth";
import {auth} from "./firebase";

const listeners = new Set<() => void>();
let disconnect: (() => void) | undefined;
const currentUid = () => auth.currentUser?.uid || "";
const serverUid = () => "";

/** One Firebase auth observation, shared across mounted cards and track previews. */
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!disconnect) disconnect = onAuthStateChanged(auth, () => {
    for (const notify of listeners) notify();
  });
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      disconnect?.();
      disconnect = undefined;
    }
  };
}

export function useAuthUid() {
  return useSyncExternalStore(subscribe, currentUid, serverUid);
}
