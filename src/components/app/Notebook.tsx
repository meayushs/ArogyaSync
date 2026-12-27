import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "framer-motion";
import { Mic, CornerDownLeft, FileText, ImageIcon, Paperclip, RotateCcw, ShieldAlert, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Bone, Handoff } from "@/components/craft/Handoff";
import { useInlineDictation } from "@/hooks/use-inline-dictation";
import { fmtStamp } from "@/lib/health/format";
import { recentTurns, thrownFailure, type ChatTurn, type KayaFailure } from "@/lib/health/kaya";
import { PDF_TYPE, UPLOAD_ACCEPT, fileProblem, type UploadPayload } from "@/lib/health/moderation";
import { askKaya } from "@/lib/kaya.functions";
import { spring } from "@/lib/motion";
import { FailureLines } from "./FailureLines";
import { btnPrimary, btnQuiet, ic } from "./styles";
import { SectionHeader } from "./SectionHeader";

interface NoteEntry {
  id: number;
  at: string;
  question: string;
  answer: string | null;
  failure: { reason: KayaFailure; detail: string | null } | null;
  /** The file sent with the question: only its name and kind are kept on screen. */
  attachment?: { name: string; pdf: boolean };
  /** Why the attachment was refused by the safety check. */
  refusal?: string;
  /** What the checked attachment showed, kept so follow-up questions still know about it. */
  findings?: string;
}

/** A file chosen in the question bar and not sent yet. */
interface Picked {
  name: string;
  pdf: boolean;
  size: number;
  /** A small preview of a chosen image. */
  url: string | null;
  /** The shrunk copy, once it is ready to send. */
  upload: UploadPayload | null;
}

const ATTACHMENT_QUESTION = "What does this attachment show?";
const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

const SUGGESTIONS = [
  "Which of my values need attention first?",
  "What does my SGPT number mean?",
  "How can home food raise my Vitamin D and B12?",
  "Can I eat rice at dinner?",
];

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Question and answer log laid out as a consultation notebook, newest entry first. */
export function Notebook({ initialPrompt = "" }: { initialPrompt?: string }) {
  const ask = useServerFn(askKaya);
  const [text, setText] = useState(initialPrompt);
  const textRef = useRef(text);
  textRef.current = text;
  const desktopTextareaRef = useRef<HTMLTextAreaElement>(null);
  const mobileTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [desktopOverflow, setDesktopOverflow] = useState(false);
  const [desktopMultiline, setDesktopMultiline] = useState(false);
  const [mobileOverflow, setMobileOverflow] = useState(false);
  const dictation = useInlineDictation({
    getText: () => textRef.current,
    onText: setText,
    maxLength: 500,
    lang: "en-IN",
  });
  const lastPrompt = useRef(initialPrompt);
  useEffect(() => {
    if (lastPrompt.current === initialPrompt) return;
    lastPrompt.current = initialPrompt;
    if (initialPrompt) setText(initialPrompt);
  }, [initialPrompt]);

  // Keep textareas sleek at single-line height and auto-grow smoothly up to 120px with no stray scrollbar.
  useEffect(() => {
    const sync = (
      el: HTMLTextAreaElement | null,
      minH: number,
      setOver: (v: boolean) => void,
      setMulti?: (v: boolean) => void,
    ) => {
      if (!el) return;
      el.style.height = "auto";
      const natural = el.scrollHeight;
      const next = Math.min(natural, 120);
      el.style.height = `${Math.max(minH, next)}px`;
      setOver(natural > 120);
      setMulti?.(natural > 48);
    };
    sync(desktopTextareaRef.current, 40, setDesktopOverflow, setDesktopMultiline);
    sync(mobileTextareaRef.current, 40, setMobileOverflow);
  }, [text]);
  const [busy, setBusy] = useState(false);
  const counter = useRef(0);
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const latest = useRef(notes);
  latest.current = notes;
  const [picked, setPicked] = useState<Picked | null>(null);
  const [pickProblem, setPickProblem] = useState<string | null>(null);
  // The shrunk copies of files in flight, by entry, so "Ask again" can resend one. A refused file is dropped at once.
  const submissionKeys = useRef(new Map<number, string>());
  const uploads = useRef(new Map<number, UploadPayload>());
  const pickToken = useRef(0);

  const dropPicked = () => {
    pickToken.current += 1;
    setPicked((old) => {
      if (old?.url) URL.revokeObjectURL(old.url);
      return null;
    });
  };
  useEffect(() => () => dropPicked(), []);

  const attach = async (file: File | undefined) => {
    if (!file) return;
    const problem = fileProblem(file);
    if (problem) {
      dropPicked();
      setPickProblem(problem);
      return;
    }
    dropPicked();
    setPickProblem(null);
    const token = pickToken.current;
    const pdf = file.type === PDF_TYPE;
    setPicked({ name: file.name, pdf, size: file.size, url: pdf ? null : URL.createObjectURL(file), upload: null });
    try {
      // Shrinking happens on the device, so a phone photo uploads quickly.
      const { prepareUpload, UploadError } = await import("@/lib/health/attachment");
      const upload = await prepareUpload(file).catch((error: unknown) => (error instanceof UploadError ? error.message : "That file could not be prepared. Choose another one."));
      if (pickToken.current !== token) return;
      if (typeof upload === "string") {
        dropPicked();
        setPickProblem(upload);
      } else setPicked((old) => (old ? { ...old, upload } : old));
    } catch {
      if (pickToken.current !== token) return;
      dropPicked();
      setPickProblem("That file could not be prepared. Choose another one.");
    }
  };

  const run = async (id: number, question: string) => {
    setBusy(true);
    setNotes((list) => list.map((n) => (n.id === id ? { ...n, answer: null, failure: null } : n)));
    // Every answered entry before this one travels with the question, oldest first, so a follow-up keeps its context.
    const history = recentTurns(
      latest.current
        .filter((n) => n.id < id && n.answer !== null)
        .sort((a, b) => a.id - b.id)
        .flatMap((n): ChatTurn[] => [
          { role: "user", content: n.findings ? `${n.question}\n\nATTACHMENT, what it shows:\n${n.findings}` : n.question },
          { role: "assistant", content: n.answer ?? "" },
        ]),
    );
    const attachment = uploads.current.get(id);
    const [result] = await Promise.all([ask({ data: { question, history, ...(attachment ? { attachment } : {}) }, headers: { "Idempotency-Key": submissionKeys.current.get(id) ?? crypto.randomUUID() } }).catch(thrownFailure), pause(500)]);
    // The copy is kept only while a retry could still need it.
    if (result.ok || result.reason === "rejected") uploads.current.delete(id);
    setNotes((list) =>
      list.map((n) => {
        if (n.id !== id) return n;
        if (result.ok) return { ...n, answer: result.reply, failure: null, ...(result.findings ? { findings: result.findings } : {}) };
        if (result.reason === "rejected") return { ...n, answer: null, failure: null, refusal: result.detail ?? "The attachment was not accepted." };
        return { ...n, answer: null, failure: { reason: result.reason, detail: result.detail } };
      }),
    );
    setBusy(false);
  };

  const submit = async (raw: string) => {
    if (dictation.listening) dictation.stop();
    const sending = picked?.upload ? picked : null;
    const question = raw.trim().slice(0, 500) || (sending ? ATTACHMENT_QUESTION : "");
    // A chosen file that is still being prepared holds the question back for a moment.
    if (question.length < 1 || busy || (picked && !sending)) return;
    counter.current += 1;
    const id = counter.current;
    submissionKeys.current.set(id, crypto.randomUUID());
    setText("");
    if (sending?.upload) uploads.current.set(id, sending.upload);
    setPickProblem(null);
    dropPicked();
    setNotes((list) => [
      { id, at: new Date().toISOString(), question, answer: null, failure: null, ...(sending ? { attachment: { name: sending.name, pdf: sending.pdf } } : {}) },
      ...list,
    ]);
    await run(id, question);
  };

  // Phones read the conversation oldest first, so a new entry lands right above the question bar: bring it into view.
  const list = useRef<HTMLOListElement>(null);
  const newest = notes[0]?.id;
  useEffect(() => {
    if (newest === undefined || !window.matchMedia("(max-width: 767px)").matches) return;
    list.current?.querySelector(`[data-note="${newest}"]`)?.scrollIntoView({ block: "end", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [newest]);

  /** The question box. Phones show a clean two-row layout pinned above the dock; wider screens keep the single-row layout under the title. */
  const composer = (id: string, mobile = false) => (
    <motion.form layout="position" transition={{ duration: 0.2 }}
      onSubmit={(e) => {
        e.preventDefault();
        void submit(text);
      }}
    >
      <label htmlFor={id} className="sr-only">
        Your question
      </label>
      {picked && (
        <div data-attachment-chip className="mb-2 flex max-w-full items-center gap-2.5 rounded-xl border bg-secondary/60 p-1.5 pr-2">
          {picked.url ? (
            <img width={40} height={40} loading="lazy" decoding="async" src={picked.url} alt="" className="size-10 shrink-0 rounded-lg border bg-card object-cover" />
          ) : (
            <span className="grid size-10 shrink-0 place-items-center rounded-lg border bg-card text-muted-foreground">
              <FileText {...ic} />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{picked.name}</span>
            <span className="num block text-[11px] text-muted-foreground">
              {picked.pdf ? "PDF" : "Image"} · {fileSize(picked.size)} · {picked.upload ? "ready to send" : "preparing"}
            </span>
          </span>
          <button
            type="button"
            aria-label="Remove attachment"
            onClick={dropPicked}
            className="tap relative grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground outline-hidden transition-colors hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>
      )}
      {pickProblem && (
        <p role="alert" data-attachment-problem className="mb-2 flex items-start gap-2 rounded-xl border border-zone-danger/30 bg-zone-danger-tint px-3 py-2 text-xs leading-relaxed">
          <ShieldAlert size={14} strokeWidth={1.5} className="mt-0.5 shrink-0 text-zone-danger" />
          <span>{pickProblem}</span>
        </p>
      )}
      {dictation.error && (
        <p role="alert" data-voice-error className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-zone-borderline/35 bg-zone-borderline-tint px-3 py-2 text-xs leading-relaxed text-foreground">
          <span>{dictation.error}</span>
          <button
            type="button"
            aria-label="Dismiss voice notice"
            onClick={dictation.clearError}
            className="tap relative grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground"
          >
            <X size={13} strokeWidth={1.75} />
          </button>
        </p>
      )}
      {mobile ? (
        <div className="flex flex-col gap-1 rounded-[26px] border border-border/80 bg-card/95 px-2.5 pb-2 pt-2.5 shadow-[0_10px_30px_-10px_oklch(0.28_0.068_269.9/0.2)] backdrop-blur-md transition-[border-color,box-shadow] duration-200 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-ring/20 dark:bg-card/90 dark:shadow-[0_14px_34px_-12px_oklch(0_0_0/0.65)]">
          <textarea
            ref={mobileTextareaRef}
            id={id}
            rows={1}
            value={text}
            maxLength={500}
            onChange={(e) => {
              if (dictation.listening) dictation.stop();
              setText(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit(text);
              }
            }}
            placeholder={dictation.listening ? "Listening in Hinglish / English..." : "Ask KayaSaiyam AI about your health..."}
            style={{ overflowY: mobileOverflow ? "auto" : "hidden" }}
            className="kaya-textarea-mobile min-h-[40px] max-h-[120px] w-full resize-none bg-transparent px-2 py-2 text-base leading-6 outline-hidden placeholder:text-muted-foreground/70"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <label
                className={`tap relative inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-hidden transition-colors hover:bg-primary/10 hover:text-primary has-focus-visible:ring-2 has-focus-visible:ring-ring dark:hover:bg-primary/15 ${busy ? "pointer-events-none opacity-45" : ""}`}
              >
                <Paperclip size={19} strokeWidth={1.85} />
                <span className="sr-only">Attach an image or PDF</span>
                <input
                  type="file"
                  accept={UPLOAD_ACCEPT}
                  disabled={busy}
                  className="sr-only"
                  onChange={(e) => {
                    void attach(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                aria-label={dictation.listening ? "Stop voice dictation" : "Ask by voice"}
                aria-pressed={dictation.listening}
                disabled={busy}
                onClick={dictation.toggle}
                className={`tap relative inline-flex size-10 shrink-0 items-center justify-center rounded-full outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 ${dictation.listening ? "bg-primary/15 text-primary ring-2 ring-primary/35 motion-safe:animate-pulse dark:bg-primary/20" : "text-muted-foreground hover:bg-primary/10 hover:text-primary dark:hover:bg-primary/15"}`}
              >
                {dictation.listening ? <Square size={14} strokeWidth={2.2} className="fill-current" /> : <Mic size={19} strokeWidth={1.85} />}
              </button>
            </div>
            <button
              type="submit"
              disabled={busy || (picked ? !picked.upload : text.trim().length < 1)}
              className={`${btnPrimary} tap relative h-10 shrink-0 px-4`}
            >
              Ask
              <CornerDownLeft size={16} strokeWidth={1.85} />
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`flex min-h-[56px] gap-1.5 border border-border/80 bg-card/95 py-2 pl-2 pr-2 shadow-[0_8px_24px_-10px_oklch(0.28_0.068_269.9/0.16)] backdrop-blur-md transition-[border-color,box-shadow,border-radius] duration-200 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-ring/20 dark:bg-card/90 dark:shadow-[0_12px_28px_-12px_oklch(0_0_0/0.58)] ${desktopMultiline ? "items-end rounded-[26px]" : "items-center rounded-full"}`}
        >
          <div className="flex shrink-0 items-center gap-0.5">
            <label
              className={`tap relative inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-hidden transition-colors hover:bg-primary/10 hover:text-primary has-focus-visible:ring-2 has-focus-visible:ring-ring dark:hover:bg-primary/15 ${busy ? "pointer-events-none opacity-45" : ""}`}
            >
              <Paperclip size={19} strokeWidth={1.85} />
              <span className="sr-only">Attach an image or PDF</span>
              <input
                type="file"
                accept={UPLOAD_ACCEPT}
                disabled={busy}
                className="sr-only"
                onChange={(e) => {
                  void attach(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              aria-label={dictation.listening ? "Stop voice dictation" : "Ask by voice"}
              aria-pressed={dictation.listening}
              disabled={busy}
              onClick={dictation.toggle}
              className={`tap relative inline-flex size-10 shrink-0 items-center justify-center rounded-full outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 ${dictation.listening ? "bg-primary/15 text-primary ring-2 ring-primary/35 motion-safe:animate-pulse dark:bg-primary/20" : "text-muted-foreground hover:bg-primary/10 hover:text-primary dark:hover:bg-primary/15"}`}
            >
              {dictation.listening ? <Square size={14} strokeWidth={2.2} className="fill-current" /> : <Mic size={19} strokeWidth={1.85} />}
            </button>
          </div>
          <textarea
            ref={desktopTextareaRef}
            id={id}
            rows={1}
            value={text}
            maxLength={500}
            onChange={(e) => {
              if (dictation.listening) dictation.stop();
              setText(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit(text);
              }
            }}
            placeholder={dictation.listening ? "Listening in Hinglish / English..." : "Ask KayaSaiyam AI about your health..."}
            style={{ overflowY: desktopOverflow ? "auto" : "hidden" }}
            className="kaya-textarea min-h-[40px] max-h-[120px] min-w-0 flex-1 resize-none bg-transparent px-1.5 py-2 text-[15px] leading-6 outline-hidden placeholder:text-muted-foreground/70"
          />
          <button
            type="submit"
            disabled={busy || (picked ? !picked.upload : text.trim().length < 1)}
            className={`${btnPrimary} h-10 shrink-0 px-4`}
          >
            Ask
            <CornerDownLeft size={16} strokeWidth={1.85} />
          </button>
        </div>
      )}
    </motion.form>
  );

  return (
    <section aria-labelledby="notebook-title" className="surface overflow-clip md:overflow-hidden">
      <header className="border-b px-5 py-5 sm:px-6">
        <SectionHeader
          id="notebook-title"
          title="Ask about your day-to-day care"
          subtitle="A running conversation that knows your record and remembers what you asked before"
        />
        <div className="mt-5 max-md:hidden">{composer("kaya-question")}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => void submit(s)}
              className="rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground outline-hidden transition-colors max-md:min-h-11 max-md:px-4 max-md:text-left hover:border-primary/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>
      </header>

      {notes.length === 0 && (
        <p className="px-5 py-10 text-sm leading-relaxed text-muted-foreground sm:px-7">
          Nothing asked yet. KayaSaiyam AI replies to what you write, and looks at your saved values only when your question is about your health.
        </p>
      )}
      <ol ref={list} className="divide-y max-md:flex max-md:flex-col-reverse max-md:divide-y-reverse">
        <AnimatePresence initial={false}>
          {notes.map((note) => (
            <motion.li key={note.id} data-note={note.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={spring} className="grid gap-4 px-5 py-6 max-md:scroll-mb-44 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:px-7">
              <div className="num text-[11px] leading-relaxed text-muted-foreground">
                <div className="text-foreground">Entry {String(note.id).padStart(2, "0")}</div>
                <div>{fmtStamp(note.at)}</div>
              </div>
              <div className="min-w-0">
                <p className="heading text-xl leading-snug">{note.question}</p>
                {note.attachment && (
                  <span data-attachment-badge className="mt-2.5 inline-flex max-w-full items-center gap-1.5 rounded-full border bg-secondary/60 py-1 pl-2 pr-2.5 text-xs text-muted-foreground">
                    {note.attachment.pdf ? <FileText size={13} strokeWidth={1.5} className="shrink-0" /> : <ImageIcon size={13} strokeWidth={1.5} className="shrink-0" />}
                    <span className="truncate">{note.attachment.name}</span>
                  </span>
                )}
                <Handoff
                  wipe
                  loading={note.answer === null && note.failure === null && !note.refusal}
                  skeleton={
                    <div className="grid gap-3">
                      {note.attachment && <p className="text-xs text-muted-foreground">Checking & analyzing attachment...</p>}
                      <AnswerSkeleton />
                    </div>
                  }
                  className="mt-4"
                >
                  {note.answer && <Reply text={note.answer} />}
                  {note.refusal && (
                    <div role="alert" data-attachment-refusal className="flex items-start gap-2.5 rounded-lg border border-zone-borderline/30 bg-zone-borderline-tint px-4 py-3 text-sm leading-relaxed">
                      <ShieldAlert size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-zone-borderline" />
                      <p className="min-w-0">{note.refusal}</p>
                    </div>
                  )}
                  {note.failure && (
                    <div role="alert" className="grid gap-3 rounded-lg border border-zone-danger/30 bg-zone-danger-tint px-4 py-3 text-sm">
                      <FailureLines reason={note.failure.reason} detail={note.failure.detail} />
                      <button type="button" disabled={busy} className={`${btnQuiet} h-9 justify-self-start`} onClick={() => void run(note.id, note.question)}>
                        <RotateCcw {...ic} />
                        Ask again
                      </button>
                    </div>
                  )}
                </Handoff>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      <div className="pointer-events-none sticky bottom-[calc(5.1rem+env(safe-area-inset-bottom))] z-10 bg-gradient-to-t from-card via-card/85 to-transparent px-3 pb-3 pt-6 md:hidden">
        <div className="pointer-events-auto">{composer("kaya-question-phone", true)}</div>
      </div>
    </section>
  );
}

/** The reply as written: paragraphs, with lines that start with a dash or a number shown as a list. */
function Reply({ text }: { text: string }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const raw of text.replace(/\*\*|__|^#+\s*/gm, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const item = /^(?:[-•*]|\d+[.)])\s+(.*)$/.exec(line);
    const last = blocks[blocks.length - 1];
    if (item) {
      if (last?.list) last.lines.push(item[1] ?? "");
      else blocks.push({ list: true, lines: [item[1] ?? ""] });
    } else blocks.push({ list: false, lines: [line] });
  }
  return (
    <div className="grid gap-3 text-[15px] leading-relaxed">
      {blocks.map((block, i) =>
        block.list ? (
          <ul key={i} className="grid gap-1.5 border-l-2 border-border pl-4">
            {block.lines.map((line, j) => (
              <li key={j}>{line}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{block.lines[0]}</p>
        ),
      )}
      <p className="text-xs text-muted-foreground">Written by KayaSaiyam AI. Not a diagnosis.</p>
    </div>
  );
}

function AnswerSkeleton() {
  return (
    <div className="grid gap-2">
      <Bone className="w-full" />
      <Bone className="w-11/12" />
      <Bone className="w-3/5" />
    </div>
  );
}
