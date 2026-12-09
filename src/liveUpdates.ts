import { useEffect } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { companyEventsUrl } from "./api";

type Change = {
  kind: "order" | "message" | "conversation" | "read" | "sale";
  conversation_id?: number;
  direction?: "in" | "out";
};

function isChange(value: unknown): value is Change {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return item.kind === "order" || item.kind === "conversation" || item.kind === "read" || item.kind === "sale"
    || (item.kind === "message" && Number.isSafeInteger(item.conversation_id)
      && (item.direction === "in" || item.direction === "out"));
}

export function useCompanyLiveUpdates(companyId: string | undefined, queryClient: QueryClient): void {
  useEffect(() => {
    if (!companyId || typeof EventSource === "undefined") return;
    let source: EventSource | null = null;
    let reconnectTimer: number | undefined;
    let flushTimer: number | undefined;
    let stopped = false;
    let reconnectDelay = 1_000;
    let refreshAll = false;
    const changes: Change[] = [];

    const flush = () => {
      flushTimer = undefined;
      if (stopped) return;
      const batch = changes.splice(0);
      const kinds = new Set(batch.map((item) => item.kind));
      const invalidate = (key: readonly unknown[]) => void queryClient.invalidateQueries({ queryKey: [...key] });
      if (refreshAll || kinds.has("order")) {
        invalidate(["orders", companyId]);
        invalidate(["dashboard", companyId]);
      }
      if (refreshAll || kinds.has("sale")) {
        invalidate(["commercial-sales", companyId]);
        invalidate(["commercial-finance", companyId]);
        invalidate(["dashboard", companyId]);
      }
      if (refreshAll || kinds.has("message") || kinds.has("conversation")) {
        invalidate(["conversations", companyId]);
        invalidate(["conversation", companyId]);
        const ids = new Set(batch.filter((item) => item.kind === "message").map((item) => item.conversation_id));
        if (refreshAll || kinds.has("conversation")) invalidate(["messages", companyId]);
        else for (const id of ids) invalidate(["messages", companyId, id]);
      }
      if (refreshAll || kinds.has("order") || kinds.has("conversation") || kinds.has("read")
        || batch.some((item) => item.kind === "message" && item.direction === "in")) {
        invalidate(["notifications", companyId]);
      }
      if (refreshAll || kinds.has("read")) invalidate(["conversations", companyId]);
      refreshAll = false;
    };

    const schedule = (change?: Change) => {
      if (change) changes.push(change);
      else refreshAll = true;
      if (flushTimer === undefined) flushTimer = window.setTimeout(flush, 75);
    };

    const connect = () => {
      if (stopped) return;
      const current = new EventSource(companyEventsUrl(companyId), { withCredentials: true });
      source = current;
      current.addEventListener("ready", () => {
        reconnectDelay = 1_000;
        schedule(); // Resync after subscription closes the initial load and reconnect race.
      });
      current.addEventListener("change", (event) => {
        try {
          const parsed: unknown = JSON.parse((event as MessageEvent).data);
          if (isChange(parsed)) schedule(parsed);
        } catch {
          // Ignore malformed events; the next connection resynchronizes from HTTP.
        }
      });
      current.onerror = () => {
        current.close();
        if (stopped) return;
        reconnectTimer = window.setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 60_000);
      };
    };

    connect();
    return () => {
      stopped = true;
      source?.close();
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (flushTimer !== undefined) window.clearTimeout(flushTimer);
    };
  }, [companyId, queryClient]);
}
