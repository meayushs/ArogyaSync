import { useCallback, useEffect, useRef, useState } from "react";
import { SPEECH_LANG_TAG, chunkSpeechText, selectBestVoice, type SpeechLanguage } from "@/lib/health/tts";

export type SpeechStatus = "idle" | "speaking" | "paused";

/**
 * Chunked browser SpeechSynthesis controller with Hindi (`hi-IN`), Marathi (`mr-IN`),
 * and English (`en-IN`) voice matching, Pause/Resume/Stop, missing-voice detection,
 * and automatic cleanup on unmount.
 */
export function useSpeechReply() {
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [voiceMissingLang, setVoiceMissingLang] = useState<SpeechLanguage | null>(null);
  const tokenRef = useRef(0);

  const stopSpeaking = useCallback(() => {
    tokenRef.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cleanup errors.
      }
    }
    setStatus("idle");
  }, []);

  useEffect(() => () => stopSpeaking(), [stopSpeaking]);

  const speakInLanguage = useCallback((text: string, language: SpeechLanguage = "en") => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setVoiceMissingLang(language);
      return false;
    }
    const chunks = chunkSpeechText(text);
    if (!chunks.length) return false;

    const synth = window.speechSynthesis;
    const voices = synth.getVoices();
    const pick = selectBestVoice(voices, language);
    // Avoid reading Devanagari in a broken English voice when no hi/mr voice is installed.
    if (!pick.matched && (language === "hi" || language === "mr") && voices.length > 0) {
      stopSpeaking();
      setVoiceMissingLang(language);
      return false;
    }

    setVoiceMissingLang(pick.matched || voices.length === 0 ? null : language);
    tokenRef.current += 1;
    const runToken = tokenRef.current;

    try {
      synth.cancel();
      setStatus("speaking");
      const playChunk = (index: number) => {
        if (tokenRef.current !== runToken || index >= chunks.length) {
          if (tokenRef.current === runToken) setStatus("idle");
          return;
        }
        const utterance = new SpeechSynthesisUtterance(chunks[index]!);
        utterance.lang = SPEECH_LANG_TAG[language];
        if (pick.voice) utterance.voice = pick.voice;
        utterance.rate = language === "en" ? 1.0 : 0.94;
        utterance.onend = () => playChunk(index + 1);
        utterance.onerror = () => {
          if (tokenRef.current === runToken) setStatus("idle");
        };
        synth.speak(utterance);
      };
      playChunk(0);
      return true;
    } catch {
      setStatus("idle");
      return false;
    }
  }, [stopSpeaking]);

  const pause = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.pause();
      setStatus("paused");
    } catch {
      // Ignore unsupported pause.
    }
  }, []);

  const resume = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.resume();
      setStatus("speaking");
    } catch {
      // Ignore unsupported resume.
    }
  }, []);

  const speak = useCallback((text: string) => speakInLanguage(text, "en"), [speakInLanguage]);

  return {
    speaking: status === "speaking",
    paused: status === "paused",
    status,
    voiceMissingLang,
    clearVoiceNotice: () => setVoiceMissingLang(null),
    speak,
    speakInLanguage,
    pause,
    resume,
    stopSpeaking,
  };
}
