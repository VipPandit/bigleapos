import { useEffect, useRef } from "react";

export function useWorkspaceSync(
  entities: string[],
  onRefresh: () => void | Promise<void>,
  options?: { debounceMs?: number; refreshOnVisibleAfterMs?: number }
) {
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const entitiesKey = entities.join("|");
  const debounceMs = options?.debounceMs ?? 450;
  const refreshOnVisibleAfterMs = options?.refreshOnVisibleAfterMs ?? 20000;

  useEffect(() => {
    const allowed = new Set(entitiesKey ? entitiesKey.split("|") : ["*"]);
    let timer: number | null = null;
    let hiddenAt = 0;

    const triggerSync = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        try {
          void onRefreshRef.current();
        } catch {}
      }, debounceMs);
    };

    const onWorkspaceUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      const entity = String(detail.entity || "workspace");
      if (allowed.has("*") || allowed.has(entity)) {
        triggerSync();
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else if (document.visibilityState === "visible") {
        if (!hiddenAt || Date.now() - hiddenAt >= refreshOnVisibleAfterMs) {
          triggerSync();
        }
        hiddenAt = 0;
      }
    };

    window.addEventListener("bigleap:workspace-updated", onWorkspaceUpdated);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener("bigleap:workspace-updated", onWorkspaceUpdated);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [entitiesKey, debounceMs, refreshOnVisibleAfterMs]);
}
