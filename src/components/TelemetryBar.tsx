import { useState, useEffect, useRef } from "react";
import * as Popover from "@radix-ui/react-popover";
import { RefreshCw, X } from "lucide-react";
import { measureConnection, type ConnectionResult } from "../lib/telemetry";

export function TelemetryBar() {
  const [result, setResult] = useState<ConnectionResult | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const refreshRequest = useRef<() => void>(() => {});
  const [now, setNow] = useState(() => Date.now());
  const [invalidated, setInvalidated] = useState(false);
  const [scheme, setScheme] = useState<string | null>(null);
  const [estimates, setEstimates] = useState<{ type?: string; rtt?: number; downlink?: number }>({});
  const [userTz, setUserTz] = useState<string | null>(null);

  useEffect(() => {
    const protocol = window.location.protocol;
    setScheme(protocol === "https:" ? "HTTPS" : protocol === "http:" ? "HTTP" : null);
    const connection = (navigator as Navigator & { connection?: EventTarget & { effectiveType?: string; rtt?: number; downlink?: number } }).connection;
    const update = () => {
      const type = connection?.effectiveType;
      const rtt = connection?.rtt;
      const downlink = connection?.downlink;
      setEstimates({
        type: type && ["slow-2g", "2g", "3g", "4g"].includes(type) ? type : undefined,
        rtt: typeof rtt === "number" && Number.isFinite(rtt) && rtt > 0 ? rtt : undefined,
        downlink: typeof downlink === "number" && Number.isFinite(downlink) && downlink > 0 ? downlink : undefined,
      });
    };
    update();
    connection?.addEventListener?.("change", update);
    return () => connection?.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    let stopped = false;
    let active: AbortController | null = null;
    let nextCheck: ReturnType<typeof setTimeout> | undefined;
    let lastStarted = -Infinity;
    let generation = 0;
    let pendingRefresh = false;
    const visible = () => document.visibilityState !== "hidden";
    const lookupTimezone = async (signal: AbortSignal): Promise<string | null> => {
      try {
        const interrupted = new Promise<never>((_, reject) => {
          signal.addEventListener("abort", () => reject(new Error("Lookup aborted")), { once: true });
        });
        const request = async () => {
          const response = await fetch("/api/timezone", { cache: "no-store", signal });
          if (!response.ok) return null;
          const data: unknown = await response.json();
          const value = data && typeof data === "object" && "timezone" in data ? data.timezone : null;
          if (typeof value !== "string" || !value || value.length >= 100) return null;
          new Intl.DateTimeFormat("en-US", { timeZone: value });
          return value;
        };
        return await Promise.race([request(), interrupted]);
      } catch { return null; }
    };
    const check = async () => {
      if (stopped || active || !visible()) return;
      clearTimeout(nextCheck);
      const wait = 1000 - (performance.now() - lastStarted);
      if (wait > 0) { nextCheck = setTimeout(check, wait); return; }
      lastStarted = performance.now();
      const startedGeneration = generation;
      pendingRefresh = false;
      const controller = new AbortController();
      active = controller;
      setIsChecking(true);
      setResult(null);
      setUserTz(null);
      const timeout = setTimeout(() => controller.abort(), 5500);
      const timezone = lookupTimezone(controller.signal).then(value => {
        if (!stopped && !controller.signal.aborted && startedGeneration === generation && visible()) setUserTz(value);
      });
      const next = await measureConnection(controller.signal);
      if (!stopped) {
        setResult(next);
        setNow(Date.now());
        if (startedGeneration === generation && visible()) setInvalidated(false);
      }
      await timezone;
      clearTimeout(timeout);
      if (!stopped) setIsChecking(false);
      active = null;
      if (!stopped && visible()) nextCheck = setTimeout(check, pendingRefresh ? Math.max(0, 1000 - (performance.now() - lastStarted)) : 20000);
    };
    const refresh = () => {
      if (stopped) return;
      generation++;
      pendingRefresh = true;
      setNow(Date.now());
      setInvalidated(true);
      setUserTz(null);
      void check();
    };
    const visibility = () => {
      setNow(Date.now());
      if (!visible()) {
        generation++;
        clearTimeout(nextCheck);
        setInvalidated(true);
        setUserTz(null);
      } else refresh();
    };
    refreshRequest.current = refresh;
    void check();
    const ageTimer = setInterval(() => setNow(Date.now()), 1000);
    document.addEventListener("visibilitychange", visibility);
    for (const event of ["online", "offline", "pageshow", "focus"]) window.addEventListener(event, refresh);
    return () => {
      stopped = true;
      clearTimeout(nextCheck);
      clearInterval(ageTimer);
      active?.abort();
      refreshRequest.current = () => {};
      document.removeEventListener("visibilitychange", visibility);
      for (const event of ["online", "offline", "pageshow", "focus"]) window.removeEventListener(event, refresh);
    };
  }, []);

  const age = result ? Math.max(0, Math.floor((Math.max(now, Date.now()) - result.checkedAt) / 1000)) : 0;
  const stale = invalidated || age >= 30;
  const available = !isChecking && !stale && result?.status === "available";
  const status = isChecking ? "Checking…" : result ? {
    available: "Request succeeded", "http-error": "HTTP error", "unexpected-response": "Unexpected response",
    "network-error": "Request failed", timeout: "Request timed out", cancelled: "Request cancelled",
  }[result.status] : "";
  const duration = isChecking ? status : stale && result ? "Stale check" : available ? `Last: ${result.durationMs} ms` : status;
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
              {result && <>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Last check duration</dt><dd className="font-mono tabular-nums">{result.durationMs} ms</dd></div>
                {result.httpStatus !== undefined && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">HTTP status</dt><dd>{result.httpStatus}</dd></div>}
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Completed</dt><dd><time dateTime={new Date(result.checkedAt).toISOString()}>{new Date(result.checkedAt).toLocaleTimeString()}</time></dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Last check age</dt><dd>{age} s ago{stale ? " · Stale" : ""}</dd></div>
              </>}
              {scheme && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">URL scheme</dt><dd>{scheme}</dd></div>}
              {estimates.type && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Browser connection estimate</dt><dd>{estimates.type}</dd></div>}
              {estimates.rtt !== undefined && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Browser RTT estimate</dt><dd>{estimates.rtt} ms</dd></div>}
              {estimates.downlink !== undefined && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Browser downlink estimate</dt><dd>{estimates.downlink} Mbps</dd></div>}
              {userTz && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">IP timezone (estimated)</dt><dd className="break-all text-right">{userTz}</dd></div>}
            </dl>

            <button
              type="button"
              onClick={() => refreshRequest.current()}
              disabled={isChecking}
              className={`mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-primary/20 bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-50 ${focus}`}
            >
              <RefreshCw aria-hidden="true" className={`h-4 w-4 ${isChecking ? "animate-spin" : ""}`} />
              {isChecking ? "Checking…" : result && result.status !== "available" ? "Retry request" : "Refresh request"}
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </aside>
  );
}
