import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, FileText, Pause, Play, Square, Volume2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Bone, Handoff } from "@/components/craft/Handoff";
import { OriginMenu } from "@/components/craft/OriginMenu";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { useSpeechReply } from "@/hooks/use-speech-reply";
import { fmtDate } from "@/lib/health/format";
import { thrownFailure, type KayaFailure, type LabExplanation } from "@/lib/health/kaya";
import { LANGUAGE_LABEL, LANGUAGE_NATIVE_NAME, type SpeechLanguage } from "@/lib/health/tts";
import { FailureLines } from "./FailureLines";
import { isDoc } from "@/lib/health/snapshot";
import { useHealth } from "@/lib/health/store";
import { METRICS, bpZone } from "@/lib/health/zones";
import { explainLab } from "@/lib/kaya.functions";
import { ZoneBadge } from "./ZoneBadge";
import { btnPrimary, btnQuiet } from "./styles";
import { SectionHeader } from "./SectionHeader";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Turns the out-of-range values on a saved report into plain-language notes. */
export function LabExplainer() {
  const { entries, profile } = useHealth();
  const sex = profile.sex;
  const explain = useServerFn(explainLab);
  const tts = useSpeechReply();
  const docs = useMemo(() => entries.filter(isDoc), [entries]);
  const [docId, setDocId] = useState<string | null>(null);
  const [language, setLanguage] = useState<SpeechLanguage>("en");
  const [cache, setCache] = useState<Record<string, LabExplanation>>({});
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [failureMap, setFailureMap] = useState<Record<string, { reason: KayaFailure; detail: string | null }>>({});
  const doc = docs.find((d) => d.id === docId) ?? docs[0];

  // Stop speech cleanly whenever report or language changes.
  useEffect(() => {
    tts.stopSpeaking();
    tts.clearVoiceNotice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.id, language]);

  if (!doc) {
    return (
      <section className="surface p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <SectionHeader
            title="Your report, in plain words"
            subtitle="Scan or save a lab report first. Its values will be explained here."
          />
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-secondary text-primary">
            <FileText size={20} strokeWidth={1.75} aria-hidden />
          </span>
        </div>
      </section>
    );
  }

  const flagged = [
    ...(doc.systolic !== undefined && bpZone(doc.systolic, doc.diastolic) !== "normal"
      ? [{ label: "Blood pressure", value: doc.diastolic !== undefined ? `${doc.systolic}/${doc.diastolic} mmHg` : `${doc.systolic} mmHg`, zone: bpZone(doc.systolic, doc.diastolic) }]
      : []),
    ...doc.metrics
      .map((m) => ({ label: METRICS[m.key].label, value: `${m.value} ${METRICS[m.key].unit}`, zone: METRICS[m.key].zone(m.value, sex) }))
      .filter((m) => m.zone !== "normal"),
  ];
  const cacheKey = `${doc.id}:${language}`;
  const cachedResult = cache[cacheKey] ?? null;
  const currentFailure = failureMap[cacheKey] ?? null;
  const isLoading = loadingKey === cacheKey;

  const run = async (targetLang: SpeechLanguage = language) => {
    const key = `${doc.id}:${targetLang}`;
    if (cache[key]) return;
    setLoadingKey(key);
    setFailureMap((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    const values = [
      ...(doc.systolic !== undefined
        ? [`Blood pressure ${doc.diastolic !== undefined ? `${doc.systolic}/${doc.diastolic}` : doc.systolic} mmHg (${bpZone(doc.systolic, doc.diastolic)}, reference < 120/80)`]
        : []),
      ...doc.metrics.map((m) => `${METRICS[m.key].label} ${m.value} ${METRICS[m.key].unit} (${METRICS[m.key].zone(m.value, sex)}, reference ${METRICS[m.key].targetFor(sex)})`),
    ].join("; ");
    const [res] = await Promise.all([
      explain({ data: { values, language: targetLang } }).catch(thrownFailure),
      pause(500),
    ]);
    if (res.ok) {
      setCache((prev) => ({ ...prev, [key]: res.explanation }));
    } else {
      setFailureMap((prev) => ({ ...prev, [key]: { reason: res.reason, detail: res.detail } }));
    }
    setLoadingKey((cur) => (cur === key ? null : cur));
  };

  const fullSpokenText = cachedResult
    ? [cachedResult.summary, ...cachedResult.items.map((i) => `${i.label}: ${i.text}`)].join(". ")
    : "";

  const hasResultOrLoading = Boolean(isLoading || cachedResult || currentFailure);

  return (
    <section aria-labelledby="explainer-title" className="surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <SectionHeader
          id="explainer-title"
          title="Your report, in plain words"
          subtitle="Lab report explainer"
        />
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-secondary text-primary">
          <FileText size={20} strokeWidth={1.75} aria-hidden />
        </span>
      </div>

      <div className="mt-5 grid gap-3">
        <OriginMenu
          align="start"
          label="Choose a report"
          trigger={
            <button type="button" className={`${btnQuiet} h-12 w-full justify-between`}>
              <span className="min-w-0 text-left">
                <span className="block truncate">{doc.title}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="num text-xs text-muted-foreground">{fmtDate(doc.at)}</span>
                <ChevronDown size={14} strokeWidth={1.5} className="text-muted-foreground" />
              </span>
            </button>
          }
          items={docs.map((d) => ({ label: d.title, hint: fmtDate(d.at), checked: d.id === doc.id, onSelect: () => setDocId(d.id) }))}
        />

        <ul className="flex flex-wrap gap-2">
          {flagged.length === 0 && <li className="text-sm text-muted-foreground">All values on this report are within range.</li>}
          {flagged.slice(0, 8).map((f) => (
            <li key={f.label} className="flex max-w-full items-center gap-2 rounded-full border bg-secondary py-1 pl-3 pr-1 text-xs max-md:border-0">
              <span className="min-w-0 truncate text-muted-foreground">{f.label}</span>
              <span className="num shrink-0">{f.value}</span>
              <ZoneBadge zone={f.zone} className="h-5 shrink-0 px-2 text-[11px]" />
            </li>
          ))}
          {flagged.length > 8 && <li className="num self-center text-xs text-muted-foreground">and {flagged.length - 8} more</li>}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Explanation language</span>
          <SquashToggle
            size="sm"
            label="Explanation language"
            value={language}
            onChange={(next) => {
              setLanguage(next);
              if (cachedResult || currentFailure) void run(next);
            }}
            options={[
              { value: "en", label: LANGUAGE_LABEL.en },
              { value: "hi", label: LANGUAGE_LABEL.hi },
              { value: "mr", label: LANGUAGE_LABEL.mr },
            ]}
          />
        </div>

        {!hasResultOrLoading && (
          <button type="button" className={btnPrimary} onClick={() => void run(language)}>
            Explain in {LANGUAGE_LABEL[language]}
          </button>
        )}
      </div>

      {hasResultOrLoading && (
        <Handoff
          className="mt-6 border-t pt-5"
          loading={isLoading}
          skeleton={
            <div className="grid gap-5">
              <div className="grid gap-2">
                <Bone className="w-full" />
                <Bone className="w-4/5" />
              </div>
              {flagged.slice(0, 4).map((f) => (
                <div key={f.label} className="grid gap-2 border-l-2 border-border pl-4">
                  <Bone className="h-3 w-40" />
                  <Bone className="w-full" />
                  <Bone className="w-3/4" />
                </div>
              ))}
            </div>
          }
        >
          {currentFailure && (
            <div role="alert" className="grid gap-3 rounded-lg border border-zone-danger/30 bg-zone-danger-tint px-4 py-3 text-sm">
              <FailureLines reason={currentFailure.reason} detail={currentFailure.detail} />
              <button type="button" className={`${btnQuiet} h-9 justify-self-start`} onClick={() => void run(language)}>
                Try again
              </button>
            </div>
          )}
          {cachedResult && (
            <div className="grid gap-4 text-[15px] leading-relaxed lg:max-h-[32rem] lg:overflow-y-auto lg:pr-1">
              <div className="flex flex-wrap items-center gap-2">
                {tts.status === "idle" ? (
                  <button
                    type="button"
                    className={`${btnQuiet} h-9 px-3.5 text-xs max-md:h-11`}
                    onClick={() => tts.speakInLanguage(fullSpokenText, language)}
                  >
                    <Volume2 size={14} strokeWidth={1.85} aria-hidden />
                    Listen ({LANGUAGE_LABEL[language]})
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className={`${btnQuiet} h-9 px-3.5 text-xs max-md:h-11`}
                      onClick={() => (tts.status === "paused" ? tts.resume() : tts.pause())}
                    >
                      {tts.status === "paused" ? <Play size={13} aria-hidden /> : <Pause size={13} aria-hidden />}
                      {tts.status === "paused" ? "Resume" : "Pause"}
                    </button>
                    <button
                      type="button"
                      className={`${btnQuiet} h-9 px-3.5 text-xs max-md:h-11`}
                      onClick={tts.stopSpeaking}
                    >
                      <Square size={12} aria-hidden />
                      Stop
                    </button>
                  </>
                )}
              </div>
              {tts.voiceMissingLang && (
                <p
                  role="status"
                  className="rounded-xl border border-zone-borderline/35 bg-zone-borderline-tint px-3.5 py-2.5 text-xs leading-relaxed text-foreground"
                >
                  No {LANGUAGE_NATIVE_NAME[tts.voiceMissingLang]} voice is installed on this browser or
                  device, so read-aloud was paused instead of using the wrong accent. Install a{" "}
                  {LANGUAGE_NATIVE_NAME[tts.voiceMissingLang]} TTS voice in your system settings to
                  listen.
                </p>
              )}
              <p>{cachedResult.summary}</p>
              {cachedResult.items.map((item) => (
                <div key={item.label} className="grid gap-1 rounded-xl bg-secondary/45 p-3.5">
                  <div className="num font-brand text-xs font-medium text-primary">{item.label}</div>
                  <p className="text-sm leading-relaxed text-foreground">{item.text}</p>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                Explained by KayaSaiyam AI (via Groq inference API). Take the report itself to your doctor.
              </p>
            </div>
          )}
        </Handoff>
      )}
    </section>
  );
}
