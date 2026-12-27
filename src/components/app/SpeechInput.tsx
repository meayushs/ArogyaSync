import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { IconMorph } from "@/components/craft/IconMorph";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { VOICE_SAMPLES, appendSpeechChunk, mergeSpeechResults, type SpeechResultLike } from "@/lib/health/voice";
import { btnQuiet, inputCls } from "./styles";

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives?: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<SpeechResultLike | undefined> }) => void) | null;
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
}: {
  text: string;
  onText: (s: string) => void;
  samples?: boolean;
  maxLength?: number;
}) {
  const [language, setLanguage] = useState("hinglish");
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [problem, setProblem] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const baseRef = useRef("");

  const clearTimer = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => {
    const w = window as SpeechWindow;
    setSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => {
      const current = recognition.current;
      recognition.current = null;
      current?.abort();
      clearTimer();
    };
  }, []);

  const stop = (abort = false) => {
    const current = recognition.current;
    recognition.current = null;
    if (abort) current?.abort();
    else current?.stop();
    setListening(false);
    setInterim("");
    clearTimer();
  };

  const start = () => {
    const w = window as SpeechWindow;
    const C = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!C) return;
    stop(true);
    const r = new C();
    recognition.current = r;
    r.lang = language === "hindi" ? "hi-IN" : "en-IN";
    r.interimResults = true;
    r.continuous = true;
    if ("maxAlternatives" in r) r.maxAlternatives = 1;
    baseRef.current = text.trim();
    setProblem("");
    setInterim("");

    r.onresult = (e) => {
      if (recognition.current !== r) return;
      const { finalText, interimText } = mergeSpeechResults(e.results);
      if (finalText) {
        const merged = appendSpeechChunk(baseRef.current, finalText).slice(0, maxLength);
        onText(merged);
      }
      setInterim(interimText);
    };

    r.onerror = (e) => {
      if (recognition.current !== r) return;
      if (e.error === "no-speech" || e.error === "aborted") {
        setListening(false);
        setInterim("");
        clearTimer();
        recognition.current = null;
        return;
      }
      setProblem(
        e.error === "not-allowed"
          ? "Microphone access was not granted. Type below or choose a sample phrase."
          : "Speech capture stopped. You can edit the transcript or try again.",
      );
      setListening(false);
      setInterim("");
      clearTimer();
      recognition.current = null;
    };

    r.onend = () => {
      if (recognition.current !== r) return;
      recognition.current = null;
      setListening(false);
      setInterim("");
      clearTimer();
    };

    try {
      r.start();
      setListening(true);
      timer.current = setTimeout(() => stop(false), 60000);
    } catch {
      recognition.current = null;
      setProblem("The microphone could not start. Type below instead.");
    }
  };

  return (
    <div
      className={`grid w-full min-w-0 gap-4 ${
        listening ? "relative z-50 rounded-2xl border border-primary/20 bg-card p-3 shadow-sm sm:p-4" : ""
      }`}
    >
      {listening && <span aria-hidden="true" className="task-scrim pointer-events-none fixed inset-0 -z-10 bg-scrim" />}
      <TactileRadio
        label="Voice language"
        value={language}
        onChange={(v) => {
          stop(true);
          setLanguage(v);
        }}
        options={[
          { value: "hinglish", label: "Hinglish" },
          { value: "hindi", label: "हिन्दी" },
          { value: "english", label: "English" },
        ]}
      />
      <div className="flex flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-4">
        <button
          type="button"
          disabled={!supported}
          aria-pressed={listening}
          onClick={() => (listening ? stop(false) : start())}
          className={`${btnQuiet} min-h-12 w-full shrink-0 justify-center sm:w-auto ${
            listening ? "ring-2 ring-primary/20" : ""
          }`}
        >
          <IconMorph state={listening ? "listening" : "idle"}>
            {listening ? <Square size={18} /> : <Mic size={18} />}
          </IconMorph>
          {listening ? "Stop listening" : "Start listening"}
        </button>
        <p className="min-w-0 text-xs leading-relaxed text-muted-foreground">
          {supported
            ? "Allow microphone access when asked. Speak clearly, then review the transcript."
            : "Speech capture is unavailable in this browser. Type below or choose a sample."}
        </p>
      </div>
      <p role="status" aria-live="polite" className="min-h-6 break-words text-sm text-muted-foreground">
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
          className={`${inputCls} h-28 min-h-24 resize-y py-3 text-base leading-relaxed md:text-sm`}
          value={text}
          maxLength={maxLength}
          onChange={(e) => {
            // Stop active dictation on manual edit so a delayed final event never overwrites what was typed.
            if (listening) stop(true);
            onText(e.target.value);
          }}
        />
      </label>
      {samples && (
        <div className="grid gap-2">
          <p className="text-xs text-muted-foreground">Try a sample phrase · nothing is saved yet</p>
          {VOICE_SAMPLES.map((s) => (
            <button
              key={s}
              type="button"
              className={`${btnQuiet} h-auto min-h-11 justify-start py-2 text-left whitespace-normal`}
              onClick={() => {
                stop(true);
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
