import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Mic, Square } from "lucide-react";
import { IconMorph } from "@/components/craft/IconMorph";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { VOICE_SAMPLES_BY_LANGUAGE, mergeSpeechResults, type SpeechResultItem, type VoiceLanguage } from "@/lib/health/voice";
import { btnQuiet, inputCls } from "./styles";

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

/** Browser capture and editable fallback share the same transcript. No automatic submission. */
export function SpeechInput({
  text,
  onText,
  samples = true,
  maxLength = 1000,
  scrim = true,
}: {
  text: string;
  onText: (s: string) => void;
  samples?: boolean;
  maxLength?: number;
  scrim?: boolean;
}) {
  const [language, setLanguage] = useState<VoiceLanguage>("hinglish");
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [problem, setProblem] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const baseText = useRef("");
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const clearTimer = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const abortCurrent = () => {
    clearTimer();
    const active = recognition.current;
    recognition.current = null;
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
  };

  useEffect(() => {
    const w = window as SpeechWindow;
    setSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => abortCurrent();
  }, []);

  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      clearTimer();
      setListening(false);
      setInterim("");
      try {
        recognition.current?.stop();
      } catch {
        // Ignore stop error on unmounted/ended recognition instance.
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listening]);

  const stop = () => {
    clearTimer();
    setListening(false);
    setInterim("");
    const active = recognition.current;
    if (!active) return;
    try {
      active.stop();
    } catch {
      abortCurrent();
    }
  };

  const start = () => {
    const w = window as SpeechWindow;
    const C = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!C) return;
    abortCurrent();
    const r = new C();
    recognition.current = r;
    r.lang = language === "hindi" ? "hi-IN" : "en-IN";
    r.interimResults = true;
    r.continuous = true;
    baseText.current = text.trim();
    setProblem("");
    setInterim("");

    r.onresult = (e) => {
      if (recognition.current !== r) return;
      const merged = mergeSpeechResults(baseText.current, e.results, maxLength);
      onTextRef.current(merged.text);
      setInterim(merged.interim);
    };

    r.onerror = (e) => {
      if (recognition.current !== r) return;
      clearTimer();
      recognition.current = null;
      setListening(false);
      setInterim("");
      if (e.error === "aborted") return;
      setProblem(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "Microphone access was not granted. Type below or choose a sample phrase."
          : e.error === "no-speech"
            ? "No speech detected. Tap Start listening and try again."
            : "Speech capture stopped. You can edit the transcript or try again.",
      );
    };

    r.onend = () => {
      if (recognition.current !== r) return;
      clearTimer();
      recognition.current = null;
      setListening(false);
      setInterim("");
    };

    try {
      r.start();
      setListening(true);
      timer.current = setTimeout(stop, 60000);
    } catch {
      abortCurrent();
      setListening(false);
      setProblem("The microphone could not start. Type below instead.");
    }
  };

  return (
    <div
      className={`grid gap-4 min-w-0 ${listening && scrim ? "relative z-[60] rounded-2xl bg-card p-4" : ""}`}
    >
      {listening && scrim && typeof document !== "undefined" &&
        createPortal(
          <span aria-hidden="true" className="task-scrim pointer-events-none fixed inset-0 z-[55] bg-scrim" />,
          document.body,
        )}
      <TactileRadio
        label="Voice language"
        value={language}
        onChange={(v) => {
          abortCurrent();
          setListening(false);
          setInterim("");
          setLanguage(v);
        }}
        options={[
          { value: "hinglish" as const, label: "Hinglish" },
          { value: "hindi" as const, label: "हिन्दी" },
          { value: "english" as const, label: "English" },
        ]}
      />
      <div className="flex items-center gap-4 max-sm:flex-col max-sm:items-stretch max-sm:gap-2.5">
        <button
          type="button"
          disabled={!supported}
          aria-pressed={listening}
          onClick={listening ? stop : start}
          className={`${btnQuiet} min-h-12 shrink-0 max-sm:w-full max-sm:justify-center ${listening ? "ring-2 ring-primary/20" : ""}`}
        >
          <IconMorph state={listening ? "listening" : "idle"}>
            {listening ? <Square aria-hidden size={18} /> : <Mic aria-hidden size={18} />}
          </IconMorph>{" "}
          {listening ? "Stop listening" : "Start listening"}
        </button>
        <p className="min-w-0 text-xs text-muted-foreground max-sm:text-center">
          {supported
            ? "Allow microphone access when asked. Speak clearly, then review the transcript."
            : "Speech capture is unavailable in this browser. Type below or choose a sample."}
        </p>
      </div>
      <p
        role="status"
        aria-live="polite"
        className="min-h-6 break-words text-sm text-muted-foreground"
      >
        {listening ? interim || "Listening…" : problem}
      </p>
      <label className="grid gap-2 text-sm">
        <span className="flex items-baseline justify-between gap-2">
          <span>Editable transcript</span>
          <span className="num text-xs text-muted-foreground">
            {text.length}/{maxLength}
          </span>
        </span>
        <textarea
          aria-label="Editable transcript"
          className={`${inputCls} h-28 resize-y py-3 max-sm:h-24 max-sm:text-base`}
          value={text}
          maxLength={maxLength}
          onChange={(e) => {
            if (listening) stop();
            onText(e.target.value);
          }}
        />
      </label>
      {samples && (
        <div className="grid gap-2">
          <p className="text-xs text-muted-foreground">Try a sample phrase · nothing is saved yet</p>
          {VOICE_SAMPLES_BY_LANGUAGE[language].map((s) => (
            <button
              key={s}
              type="button"
              className={`${btnQuiet} h-auto min-h-11 justify-start py-2 text-left whitespace-normal`}
              onClick={() => {
                abortCurrent();
                setListening(false);
                setInterim("");
                onText(s);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
