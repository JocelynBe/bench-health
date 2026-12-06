"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { cachedDraft, decisionsSnapshot, setCachedDraft, subscribeDecisions, type Decision, type Drafted } from "./agent";
import type { InboxItem } from "./ehr";

/** The agent's draft for each item, filled in as they arrive. */
export function useDrafts(items: InboxItem[] | null) {
  const [drafts, setDrafts] = useState<Record<string, Drafted>>({});
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  });
  const key = items?.map((i) => `${i.id}|${i.text}`).join(",") ?? "";
  useEffect(() => {
    let live = true;
    for (const i of itemsRef.current ?? [])
      cachedDraft(i).then(
        (v) => live && setDrafts((d) => ({ ...d, [i.id]: v })),
        () => {},
      );
    return () => {
      live = false;
    };
  }, [key]);
  const update = (item: InboxItem, value: Drafted) => {
    setCachedDraft(item, value);
    setDrafts((d) => ({ ...d, [item.id]: value }));
  };
  return { drafts, update };
}

/** The doctor's approve/dismiss decisions, kept in this browser. */
export function useDecisions(): Record<string, Decision> {
  const raw = useSyncExternalStore(subscribeDecisions, decisionsSnapshot, () => "{}");
  return useMemo(() => {
    try {
      return JSON.parse(raw) as Record<string, Decision>;
    } catch {
      return {};
    }
  }, [raw]);
}
