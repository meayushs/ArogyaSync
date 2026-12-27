import { z } from "zod";

export const voiceValuesSchema = z.object({
  systolic: z.number().min(60).max(260).optional(), diastolic: z.number().min(30).max(160).optional(),
  glucose: z.number().min(20).max(600).optional(), glucoseType: z.enum(["fasting", "post"]).optional(),
  heartRate: z.number().min(30).max(220).optional(), spo2: z.number().min(50).max(100).optional(), bmi: z.number().min(10).max(70).optional(),
}).strict();
export type VoiceValues = z.infer<typeof voiceValuesSchema>;
export type VoiceLanguage = "hinglish" | "hindi" | "english";
export const VOICE_SAMPLES_BY_LANGUAGE: Record<VoiceLanguage, readonly string[]> = {
  hinglish: [
    "Aaj subah khali pet sugar 104 aur BP 124 by 82 tha",
    "Mera SpO2 98 percent aur pulse 74 hai",
    "Khane ke baad sugar 156 aur blood pressure 120 by 80 hai",
  ],
  hindi: [
    "आज सुबह खाली पेट शुगर 104 और बीपी 124 बाय 82 था",
    "मेरा ऑक्सीजन 98 प्रतिशत और पल्स 74 है",
    "खाने के बाद शुगर 156 और ब्लड प्रेशर 120 बाय 80 है",
  ],
  english: [
    "This morning my fasting sugar was 104 and BP 124 over 82",
    "My SpO2 is 98 percent and heart rate is 74",
    "After meal sugar is 156 and blood pressure is 120 over 80",
  ],
};
export const VOICE_SAMPLES = VOICE_SAMPLES_BY_LANGUAGE.hinglish;
const WORD_NUMBERS: Record<string, number> = { zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, thirteen:13, fourteen:14, fifteen:15, sixteen:16, seventeen:17, eighteen:18, nineteen:19, twenty:20, thirty:30, forty:40, fifty:50, sixty:60, seventy:70, eighty:80, ninety:90, ek:1, do:2, teen:3, char:4, paanch:5, chhe:6, saat:7, aath:8, nau:9, dus:10, bees:20, tees:30, chalis:40, pachas:50, saath:60, sattar:70, assi:80, nabbe:90, एक:1, दो:2, तीन:3, चार:4, पांच:5, पाँच:5, छह:6, सात:7, आठ:8, नौ:9, दस:10, बीस:20, तीस:30, चालीस:40, पचास:50, साठ:60, सत्तर:70, अस्सी:80, नब्बे:90, अट्ठानवे:98, चौहत्तर:74, चौरासी:84, बयासी:82 };
export function normalizeVoice(raw: string) {
  const base = raw.toLowerCase().replace(/[०-९]/g, c => String(c.charCodeAt(0)-0x0966)).replace(/-/g," ");
  const tokens = base.split(/\s+/); const out: string[] = [];
  for (let i=0;i<tokens.length;i++) {
    const token = tokens[i] ?? "";
    if (WORD_NUMBERS[token] === undefined && !["hundred","सौ","sau"].includes(token)) { out.push(token); continue; }
    let n=0; let current=0;
    while (i<tokens.length) {
      const word=tokens[i] ?? "";
      if (["hundred","सौ","sau"].includes(word)) current=(current || 1)*100;
      else if (WORD_NUMBERS[word] !== undefined) current+=WORD_NUMBERS[word] ?? 0;
      else break;
      i++;
    }
    n+=current; out.push(String(n)); i--;
  }
  return out.join(" ");
}
/** Conservative local extraction; unrecognised values stay absent for review. */
export function parseVoice(raw: string): VoiceValues {
  const t=normalizeVoice(raw); const values: Record<string, unknown>={};
  const bp=/(?:\bbp\b|blood pressure|ब्लड प्रेशर|बीपी|रक्तचाप)\D{0,24}(\d{2,3})\s*(?:by|over|\/|बाय|पर|बटा)\s*(\d{2,3})/u.exec(t);
  if(bp) { values['systolic']=Number(bp[1]); values['diastolic']=Number(bp[2]); }
  const pick=(key:string, re:RegExp) => { const m=re.exec(t); if(m) values[key]=Number(m[1]); };
  pick('glucose',/(?:sugar|glucose|शुगर|ग्लूकोज)\D{0,24}(\d{2,3}(?:\.\d+)?)/u);
  if(values['glucose']!==undefined && /khali pet|khaali pet|fasting|खाली पेट/.test(t)) values['glucoseType']='fasting';
  if(values['glucose']!==undefined && /khane ke baad|post.?meal|after (?:food|meal)|खाने के बाद/.test(t)) values['glucoseType']='post';
  pick('spo2',/(?:spo\s*2|oxygen|ऑक्सीजन|एसपीओ2)\D{0,24}(\d{2,3}(?:\.\d+)?)/u);
  pick('heartRate',/(?:pulse|heart rate|पल्स|नाड़ी|धड़कन)\D{0,24}(\d{2,3})/u);
  pick('bmi',/(?:\bbmi\b|बीएमआई)\D{0,24}(\d{2}(?:\.\d+)?)/u);
  const valid: Record<string, unknown>={};
  for (const [key,value] of Object.entries(values)) { const check=voiceValuesSchema.safeParse({[key]:value}); if(check.success) valid[key]=value; }
  return voiceValuesSchema.parse(valid);
}

export interface SpeechResultItem {
  isFinal: boolean;
  0: { transcript: string };
}

function normSpeech(s: string) {
  return s
    .toLowerCase()
    .replace(/[.,!?;:।]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Joins two transcript segments without repeating lines when mobile/desktop
 * Web Speech API emits cumulative expansions or duplicate final chunks.
 */
export function appendSpeechSegment(prev: string, next: string): string {
  const a = prev.trim().replace(/\s+/g, " ");
  const b = next.trim().replace(/\s+/g, " ");
  if (!b) return a;
  if (!a) return b;
  const na = normSpeech(a);
  const nb = normSpeech(b);
  if (!nb) return a;
  if (!na) return b;
  // Ignore exact duplicate or a tail already present as whole words.
  if (na === nb || na.endsWith(` ${nb}`)) return a;
  // Replace when the browser sends a cumulative expansion starting with prev.
  if (nb.startsWith(`${na} `)) return b;
  // Merge word-boundary overlap (e.g. "what is my" + "is my sugar").
  const aWords = a.split(" ");
  const bWords = b.split(" ");
  const maxOverlap = Math.min(aWords.length, bWords.length);
  for (let k = maxOverlap; k >= 1; k--) {
    const tail = normSpeech(aWords.slice(-k).join(" "));
    const head = normSpeech(bWords.slice(0, k).join(" "));
    if (tail && tail === head) {
      return [...aWords, ...bWords.slice(k)].join(" ");
    }
  }
  return `${a} ${b}`;
}

/**
 * Rebuilds final and interim transcripts from the full SpeechRecognitionResultList
 * (index 0..length-1) instead of appending from e.resultIndex, preventing repeated
 * lines when browsers re-index or replay finalized results.
 */
export function mergeSpeechResults(
  base: string,
  results: ArrayLike<SpeechResultItem | undefined>,
  maxLength = 1000,
): { finalText: string; text: string; interim: string } {
  let finalText = "";
  let interim = "";
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const chunk = result?.[0]?.transcript?.trim() ?? "";
    if (!result || !chunk) continue;
    if (result.isFinal) {
      finalText = appendSpeechSegment(finalText, chunk);
    } else {
      interim = appendSpeechSegment(interim, chunk);
    }
  }
  const combined = appendSpeechSegment(base, finalText).slice(0, maxLength);
  const normCombined = normSpeech(combined);
  const normInterim = normSpeech(interim);
  const cleanInterim =
    normInterim && (normCombined === normInterim || normCombined.endsWith(` ${normInterim}`))
      ? ""
      : interim;
  return { finalText, text: combined, interim: cleanInterim };
}
