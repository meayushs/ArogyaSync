import { useCallback, useState } from "react";

/**
 * Concise spoken confirmation via browser SpeechSynthesis with silent text fallback.
 * Never throws when audio/voices are unavailable or blocked by autoplay rules.
 */
export function useSpeechReply() {
  const [speaking, setSpeaking] = useState(false);

  const speak = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
    const message = text.trim();
    if (!message) return false;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(message);
      utterance.lang = "en-IN";
      utterance.rate = 1.02;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      setSpeaking(false);
      return false;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis errors.
    }
    setSpeaking(false);
  }, []);

  return { speaking, speak, stopSpeaking };
}
