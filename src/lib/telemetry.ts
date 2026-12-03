export type ConnectionResult = {
  status: "available" | "http-error" | "unexpected-response" | "network-error" | "timeout" | "cancelled";
  durationMs: number;
  checkedAt: number;
  httpStatus?: number;
};

export async function measureConnection(signal: AbortSignal): Promise<ConnectionResult> {
  const start = performance.now();
  let httpStatus: number | undefined;
  const finish = (status: ConnectionResult["status"]): ConnectionResult => ({
    status, durationMs: Math.max(0, Math.round(performance.now() - start)), checkedAt: Date.now(),
    ...(httpStatus === undefined ? {} : { httpStatus }),
  });
  if (signal.aborted) return finish("cancelled");
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(() => { timedOut = true; abort(); }, 5000);
  try {
    const interrupted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(new Error("Request aborted")), { once: true });
    });
    const request = async (): Promise<ConnectionResult["status"]> => {
      const response = await fetch("/ping.txt", { cache: "no-store", redirect: "error", signal: controller.signal });
      if (Number.isInteger(response.status) && response.status >= 100 && response.status <= 599) httpStatus = response.status;
      const body = await response.text();
      if (!response.ok) return "http-error";
      return body.trim() === "ok" ? "available" : "unexpected-response";
    };
    return finish(await Promise.race([request(), interrupted]));
  } catch {
    return finish(timedOut ? "timeout" : signal.aborted ? "cancelled" : "network-error");
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}
