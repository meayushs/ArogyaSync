const RELOAD_GUARD_KEY = "arogyasync.chunk-reload";

/** Detects dynamic-import failures caused by stale hashed chunks after a new deployment. */
export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : "";
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    message,
  );
}

/** Reloads once per session to fetch fresh chunks after a deployment, preventing infinite loops. */
export function tryChunkReloadOnce(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.sessionStorage.getItem(RELOAD_GUARD_KEY) === "1") return false;
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, "1");
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function clearChunkReloadGuard() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(RELOAD_GUARD_KEY);
  } catch {
    // Ignore storage errors.
  }
}
