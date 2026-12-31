/**
 * Pure Hindi / Marathi / English report-explanation language & Web Speech TTS helpers.
 * Chunks text cleanly on sentence boundaries so Chrome/Android Web Speech never drops mid-paragraph.
 */

export type SpeechLanguage = "en" | "hi" | "mr";

export const SPEECH_LANG_TAG: Record<SpeechLanguage, string> = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
};

export const LANGUAGE_LABEL: Record<SpeechLanguage, string> = {
  en: "English",
  hi: "हिन्दी",
  mr: "मराठी",
};

export const LANGUAGE_NATIVE_NAME: Record<SpeechLanguage, string> = {
  en: "English",
  hi: "Hindi (हिन्दी)",
  mr: "Marathi (मराठी)",
};

/** Splits long explanations into <= maxChars chunks at natural punctuation boundaries (incl. Devanagari danda `।`). */
export function chunkSpeechText(raw: string, maxChars = 175): string[] {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.match(/[^.।!?\n]+[.।!?\n]*/g) ?? [clean];
  const chunks: string[] = [];
  let buf = "";

  const pushLong = (segment: string) => {
    const words = segment.trim().split(/\s+/);
    let part = "";
    for (const w of words) {
      if (!part) part = w;
      else if (part.length + 1 + w.length <= maxChars) part += ` ${w}`;
      else {
        chunks.push(part);
        part = w;
      }
    }
    if (part) chunks.push(part);
  };

  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if (trimmed.length > maxChars) {
      if (buf) {
        chunks.push(buf);
        buf = "";
      }
      pushLong(trimmed);
      continue;
    }
    if (!buf) buf = trimmed;
    else if (buf.length + 1 + trimmed.length <= maxChars) buf += ` ${trimmed}`;
    else {
      chunks.push(buf);
      buf = trimmed;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export interface VoicePickResult<V extends { lang: string } = { lang: string }> {
  voice: V | null;
  /** True only when a native voice matching the requested language family was found. */
  matched: boolean;
}

/** Selects the best installed voice for `en-IN`, `hi-IN`, or `mr-IN`, avoiding broken cross-script fallbacks. */
export function selectBestVoice<V extends { lang: string }>(
  voices: readonly V[],
  language: SpeechLanguage,
): VoicePickResult<V> {
  const target = SPEECH_LANG_TAG[language].toLowerCase();
  const base = language.toLowerCase();
  const exact = voices.find((v) => v.lang.toLowerCase().replace("_", "-") === target);
  if (exact) return { voice: exact, matched: true };
  const family = voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith(`${base}-`) || v.lang.toLowerCase() === base);
  if (family) return { voice: family, matched: true };
  // For English, allow any English voice; for Hindi/Marathi, flag missing voice so UI warns the user.
  if (language === "en") {
    const anyEn = voices.find((v) => v.lang.toLowerCase().startsWith("en"));
    if (anyEn) return { voice: anyEn, matched: true };
  }
  return { voice: null, matched: false };
}

/** Builds a concise instruction suffix asking Groq for natural everyday Devanagari explanations. */
export function reportLanguagePrompt(language: SpeechLanguage): string {
  if (language === "hi") {
    return "Write the summary and every item explanation in natural, everyday, warm Hindi using Devanagari script (NOT stiff word-for-word translation). Preserve all exact numbers, decimal values, biomarker names (like HbA1c, LDL, BP, TSH), and units accurately in English/digits. Remain non-diagnostic.";
  }
  if (language === "mr") {
    return "Write the summary and every item explanation in natural, everyday, warm Marathi using Devanagari script (NOT stiff word-for-word translation). Preserve all exact numbers, decimal values, biomarker names (like HbA1c, LDL, BP, TSH), and units accurately in English/digits. Remain non-diagnostic.";
  }
  return "Write in calm, plain Indian English. Preserve all exact numbers, biomarker names, and units accurately. Remain non-diagnostic.";
}
