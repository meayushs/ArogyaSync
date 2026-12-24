import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";
const KEY = "arogyasync.theme";

/** Runs in <head> before paint. Light is the default; only an explicit saved choice turns dark on. */
export const THEME_BOOT_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

// Every switch on the page follows the same choice, so they are told when it changes.
const listeners = new Set<(theme: Theme) => void>();

export function useTheme() {
  // The server cannot know the saved theme, so start from light and read the real one after mount.
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    listeners.add(setTheme);
    return () => void listeners.delete(setTheme);
  }, []);

  const set = useCallback((next: Theme) => {
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Storage can be unavailable in private windows; the choice still holds for this visit.
    }
    listeners.forEach((tell) => tell(next));
  }, []);

  const toggle = useCallback(() => set(document.documentElement.classList.contains("dark") ? "light" : "dark"), [set]);

  return { theme, toggle, set };
}
