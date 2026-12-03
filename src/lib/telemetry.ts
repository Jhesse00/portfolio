export type ConnectionResult =
  | { status: "available"; durationMs: number }
  | { status: "unavailable" };

export async function measureConnection(signal: AbortSignal): Promise<ConnectionResult> {
  if (signal.aborted) return { status: "unavailable" };
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 5000);
  const start = performance.now();
  try {
    const interrupted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(new Error("Request aborted")), { once: true });
    });
    const request = async (): Promise<ConnectionResult> => {
      const response = await fetch("/ping.txt", { cache: "no-store", signal: controller.signal });
      if (!response.ok || (await response.text()).trim() !== "ok") return { status: "unavailable" };
      return { status: "available", durationMs: Math.round(performance.now() - start) };
    };
    return await Promise.race([request(), interrupted]);
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}
