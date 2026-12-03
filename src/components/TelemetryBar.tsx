import { useState, useEffect } from "react";
import * as Popover from "@radix-ui/react-popover";
import { RefreshCw, X } from "lucide-react";
import { measureConnection, type ConnectionResult } from "../lib/telemetry";

export function TelemetryBar() {
  const [result, setResult] = useState<ConnectionResult | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [scheme, setScheme] = useState("Unknown");
  const [connectionType, setConnectionType] = useState("Not reported");
  const [userTz, setUserTz] = useState("Checking…");

  useEffect(() => {
    const protocol = window.location.protocol;
    setScheme(protocol === "https:" ? "HTTPS" : protocol === "http:" ? "HTTP" : "Unknown");
    const connection = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
    setConnectionType(connection?.effectiveType || "Not reported");

  }, []);

  useEffect(() => {
    let stopped = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    setUserTz("Checking…");
    void (async () => {
      let timezone = "Unavailable";
      try {
        const response = await fetch("/api/timezone", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Timezone lookup failed");
        const data: unknown = await response.json();
        const value = data && typeof data === "object" && "timezone" in data ? data.timezone : null;
        if (typeof value === "string" && value.length > 0 && value.length < 100) {
          new Intl.DateTimeFormat("en-US", { timeZone: value });
          timezone = value;
        }
      } catch { /* Never substitute browser timezone for an IP lookup failure. */ }
      finally { clearTimeout(timeout); }
      if (!stopped) setUserTz(timezone);
    })();
    return () => {
      stopped = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [refresh]);

  useEffect(() => {
    let stopped = false;
    let active: AbortController | null = null;
    const check = async () => {
      if (active || stopped) return;
      const controller = new AbortController();
      active = controller;
      setIsChecking(true);
      setResult(null);
      const next = await measureConnection(controller.signal);
      if (!stopped) {
        setResult(next);
        setIsChecking(false);
      }
      active = null;
    };
    void check();
    const interval = setInterval(check, 20000);
    return () => {
      stopped = true;
      clearInterval(interval);
      active?.abort();
    };
  }, [refresh]);

  const available = !isChecking && result?.status === "available";
  const status = isChecking ? "Checking…" : available ? "Request succeeded" : "Unavailable";
  const duration = available ? `${result.durationMs} ms` : status;
  const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card";

  return (
    <aside className="fixed bottom-5 left-5 z-40 sm:bottom-6 sm:left-6" aria-label="Website connection">
      <Popover.Root>
        <Popover.Trigger asChild>
          <button
            type="button"
            className={`card-sheen inline-flex min-h-11 items-center gap-2 rounded-full border border-border/80 bg-card/90 px-3 text-[11px] text-foreground backdrop-blur-xl hover:border-primary/50 ${focus}`}
            aria-label="View website connection details"
          >
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${available ? "bg-emerald-400" : "bg-muted-foreground"}`} />
            <span>Website connection</span>
            <span className="font-mono tabular-nums" role="status">{duration}</span>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="top" align="start" sideOffset={12} collisionPadding={12}
            aria-label="Website connection details"
            className="card-sheen z-50 w-80 max-w-[calc(100vw-24px)] rounded-xl border border-border/90 bg-card p-4 text-xs text-foreground shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-2">
              <h2 className="font-semibold">Website connection</h2>
              <Popover.Close asChild>
                <button type="button" aria-label="Close website connection details" className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded hover:bg-secondary ${focus}`}>
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Popover.Close>
            </div>
            <dl className="mt-3 space-y-3">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Last request</dt><dd role="status">{status}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">HTTP request time</dt><dd className="font-mono tabular-nums">{duration}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">URL scheme</dt><dd>{scheme}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Browser connection estimate</dt><dd>{connectionType}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">IP timezone (estimated)</dt><dd className="break-all text-right">{userTz}</dd></div>
            </dl>

            <button
              type="button"
              onClick={() => { setIsChecking(true); setResult(null); setRefresh(value => value + 1); }}
              disabled={isChecking}
              className={`mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-primary/20 bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-50 ${focus}`}
            >
              <RefreshCw aria-hidden="true" className={`h-4 w-4 ${isChecking ? "animate-spin" : ""}`} />
              {isChecking ? "Checking…" : result?.status === "unavailable" ? "Retry request" : "Refresh request"}
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </aside>
  );
}
