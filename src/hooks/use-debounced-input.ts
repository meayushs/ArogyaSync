import { useEffect, useRef, useState } from "react";
/** Typing stays immediate; only the expensive URL/search update waits 275ms. */
export function useDebouncedInput(value: string, onChange: (value: string) => void) {
  const [draft, setDraft] = useState(value);
  const latest = useRef(onChange); latest.current = onChange;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { if (timer.current) clearTimeout(timer.current); setDraft(value); }, [value]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const update = (next: string) => { setDraft(next); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => latest.current(next), 275); };
  const clear = () => { if (timer.current) clearTimeout(timer.current); setDraft(""); latest.current(""); };
  return { draft, update, clear };
}
