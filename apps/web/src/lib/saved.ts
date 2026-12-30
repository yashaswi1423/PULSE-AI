"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { StoryItem } from "./types";

export const SAVED_STORAGE_KEY = "pulseai_hub_saved_items_v1";

export function useSavedItems() {
  const [savedItems, setSavedItems] = useState<StoryItem[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedItems(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const savedIds = useMemo(() => new Set(savedItems.map((i) => i.id)), [savedItems]);

  const toggleSave = useCallback((item: StoryItem) => {
    setSavedItems((prev) => {
      const exists = prev.some((p) => p.id === item.id);
      const next = exists ? prev.filter((p) => p.id !== item.id) : [item, ...prev];
      try {
        localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  return { savedItems, savedIds, toggleSave };
}
