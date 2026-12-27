import { useCallback, useEffect, useRef, useState } from "react";
import { appendSpeechSegment, mergeSpeechResults, type SpeechResultItem } from "@/lib/health/voice";

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<SpeechResultItem> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const MAX_SESSION_MS = 60_000;
const MAX_RESTARTS = 3;

/**
 * Streams live Hinglish/English speech recognition directly into an editable chat textbox.
 * Uses `en-IN` (the app's proven Hinglish locale), full-list deduplication (`mergeSpeechResults`),
 * and never auto-submits.
 */
export function useInlineDictation({
  getText,
  onText,
  maxLength = 500,
  lang = "en-IN",
}: {
  getText: () => string;
  onText: (next: string) => void;
  maxLength?: number;
  lang?: string;
}) {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<Recognition | null>(null);
  const sessionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wantListeningRef = useRef(false);
  const restartsRef = useRef(0);
  const baseTextRef = useRef("");
  const lastCommittedRef = useRef("");

  const getTextRef = useRef(getText);
  const onTextRef = useRef(onText);
  getTextRef.current = getText;
  onTextRef.current = onText;

  const clearTimer = useCallback(() => {
    if (sessionTimerRef.current) {
      clearTimeout(sessionTimerRef.current);
      sessionTimerRef.current = null;
    }
  }, []);

  const abortCurrent = useCallback(() => {
    clearTimer();
    const active = recognitionRef.current;
    recognitionRef.current = null;
    if (active) {
      active.onresult = null;
      active.onerror = null;
      active.onend = null;
      try {
        active.abort();
      } catch {
        // Ignore already-stopped instances.
      }
    }
  }, [clearTimer]);

  useEffect(() => {
    const w = window as SpeechWindow;
    setSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => {
      wantListeningRef.current = false;
      abortCurrent();
    };
  }, [abortCurrent]);

  const stop = useCallback(() => {
    wantListeningRef.current = false;
    clearTimer();
    setListening(false);
    const active = recognitionRef.current;
    if (!active) return;
    try {
      active.stop();
    } catch {
      abortCurrent();
    }
  }, [abortCurrent, clearTimer]);

  const clearError = useCallback(() => setError(null), []);

  const launchSession = useCallback(() => {
    const w = window as SpeechWindow;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setSupported(false);
      setListening(false);
      wantListeningRef.current = false;
      setError("Voice input isn't supported in this browser. Type your question below.");
      return;
    }

    abortCurrent();
    const r = new Ctor();
    recognitionRef.current = r;
    r.lang = lang;
    r.interimResults = true;
    r.continuous = true;

    r.onresult = (e) => {
      if (recognitionRef.current !== r || !wantListeningRef.current) return;
      restartsRef.current = 0;
      const merged = mergeSpeechResults(baseTextRef.current, e.results, maxLength);
      lastCommittedRef.current = merged.text;
      // Show live interim speech smoothly right inside the main chat textbox.
      const preview = appendSpeechSegment(merged.text, merged.interim).slice(0, maxLength);
      onTextRef.current(preview);
    };

    r.onerror = (e) => {
      if (recognitionRef.current !== r) return;
      if (e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wantListeningRef.current = false;
        abortCurrent();
        setListening(false);
        setError("Microphone permission was denied. Allow mic access or type your question.");
        return;
      }
      if (e.error === "audio-capture") {
        wantListeningRef.current = false;
        abortCurrent();
        setListening(false);
        setError("No microphone was found. Type your question below.");
        return;
      }
      if (e.error === "no-speech") {
        // Silence pauses are normal; let onend handle graceful stop/restart.
        return;
      }
      wantListeningRef.current = false;
      abortCurrent();
      setListening(false);
      setError("Voice dictation stopped. You can keep editing or tap the mic to resume.");
    };

    r.onend = () => {
      if (recognitionRef.current !== r) return;
      recognitionRef.current = null;
      // Commit finalized text cleanly before optional mobile auto-restart.
      if (lastCommittedRef.current) {
        baseTextRef.current = lastCommittedRef.current;
        onTextRef.current(lastCommittedRef.current);
      }
      if (wantListeningRef.current && restartsRef.current < MAX_RESTARTS) {
        restartsRef.current += 1;
        launchSession();
        return;
      }
      wantListeningRef.current = false;
      clearTimer();
      setListening(false);
    };

    try {
      r.start();
      setListening(true);
      sessionTimerRef.current = setTimeout(stop, MAX_SESSION_MS);
    } catch {
      wantListeningRef.current = false;
      abortCurrent();
      setListening(false);
      setError("Couldn't start the microphone. Type your question instead.");
    }
  }, [abortCurrent, clearTimer, lang, maxLength, stop]);

  const start = useCallback(() => {
    setError(null);
    const w = window as SpeechWindow;
    if (!(w.SpeechRecognition || w.webkitSpeechRecognition)) {
      setSupported(false);
      setError("Voice input isn't supported in this browser. Type your question below.");
      return;
    }
    const existing = getTextRef.current().trim();
    baseTextRef.current = existing;
    lastCommittedRef.current = existing;
    restartsRef.current = 0;
    wantListeningRef.current = true;
    launchSession();
  }, [launchSession]);

  const toggle = useCallback(() => {
    if (listening || wantListeningRef.current) stop();
    else start();
  }, [listening, start, stop]);

  return { supported, listening, error, start, stop, toggle, clearError };
}
