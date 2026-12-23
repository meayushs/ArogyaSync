import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";
const KEY = "arogyasync.theme";

/** Runs in <head> before paint. Light is the default; only an explicit saved choice turns dark on. */
export const THEME_BOOT_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export function useTheme() {
  // The server cannot know the saved theme, so start from light and read the real one after mount.
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  const toggle = useCallback(() => {
    const next: Theme = document.documentElement.classList.contains("dark") ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Storage can be unavailable in private windows; the choice still holds for this visit.
    }
    setTheme(next);
  }, []);

  return { theme, toggle };
}
