"use client";
import { useEffect, useRef, useState } from "react";

// Load data on mount, when `key` changes, and on reload(); keeps the last value while reloading.
export function useAsync<T>(fn: () => Promise<T>, key: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    let live = true;
    fnRef.current().then(
      (v) => {
        if (live) {
          setData(v);
          setError(null);
        }
      },
      (e) => {
        if (live) setError(e);
      },
    );
    return () => {
      live = false;
    };
  }, [key, tick]);

  return { data, error, reload: () => setTick((t) => t + 1) };
}
