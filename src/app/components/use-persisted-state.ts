"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

export function usePersistedState<T>(key: string, initialValue: T): [T, Dispatch<SetStateAction<T>>, boolean] {
  const [value, setValue] = useState(initialValue);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored !== null) setValue(JSON.parse(stored) as T);
    } catch {
      // Keep the in-memory default when browser storage is unavailable or invalid.
    }
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // The page remains usable when browser storage is full or unavailable.
    }
  }, [key, ready, value]);
  return [value, setValue, ready];
}
