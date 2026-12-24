import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "framer-motion";
import { CornerDownLeft, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Bone, Handoff } from "@/components/craft/Handoff";
import { fmtStamp } from "@/lib/health/format";
import { recentTurns, thrownFailure, type ChatTurn, type KayaFailure } from "@/lib/health/kaya";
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
}

const SUGGESTIONS = [
  "Which of my values need attention first?",
  "What does my SGPT number mean?",
  "How can home food raise my Vitamin D and B12?",
  "Can I eat rice at dinner?",
];

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Question and answer log laid out as a consultation notebook, newest entry first. */
export function Notebook() {
  const ask = useServerFn(askKaya);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const counter = useRef(0);
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const latest = useRef(notes);
  latest.current = notes;

  const run = async (id: number, question: string) => {
    setBusy(true);
    setNotes((list) => list.map((n) => (n.id === id ? { ...n, answer: null, failure: null } : n)));
    // Every answered entry before this one travels with the question, oldest first, so a follow-up keeps its context.
    const history = recentTurns(
      latest.current
        .filter((n) => n.id < id && n.answer !== null)
        .sort((a, b) => a.id - b.id)
        .flatMap((n): ChatTurn[] => [
          { role: "user", content: n.question },
          { role: "assistant", content: n.answer ?? "" },
        ]),
    );
    const [result] = await Promise.all([ask({ data: { question, history } }).catch(thrownFailure), pause(500)]);
    setNotes((list) =>
      list.map((n) =>
        n.id === id
          ? result.ok
            ? { ...n, answer: result.reply, failure: null }
            : { ...n, answer: null, failure: { reason: result.reason, detail: result.detail } }
          : n,
      ),
    );
    setBusy(false);
  };

  const submit = async (raw: string) => {
    const question = raw.trim().slice(0, 500);
    if (question.length < 1 || busy) return;
    counter.current += 1;
    const id = counter.current;
    setText("");
    setNotes((list) => [{ id, at: new Date().toISOString(), question, answer: null, failure: null }, ...list]);
    await run(id, question);
  };

  // Phones read the conversation oldest first, so a new entry lands right above the question bar: bring it into view.
  const list = useRef<HTMLOListElement>(null);
  const newest = notes[0]?.id;
  useEffect(() => {
    if (newest === undefined || !window.matchMedia("(max-width: 767px)").matches) return;
    list.current?.querySelector(`[data-note="${newest}"]`)?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [newest]);

  /** The question box. Phones show it pinned above the dock at the end of the conversation; wider screens show it under the title. */
  const composer = (id: string) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit(text);
      }}
    >
      <label htmlFor={id} className="sr-only">
        Your question
      </label>
      <div className="flex items-end gap-2 rounded-xl border border-input bg-card p-2 focus-within:border-primary">
        <textarea
          id={id}
          rows={2}
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit(text);
            }
          }}
          placeholder="Write anything, from a quick hello to a question about your report"
          className="min-h-12 min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 text-base leading-relaxed outline-hidden placeholder:text-muted-foreground/70 md:text-[15px]"
        />
        <button type="submit" disabled={busy || text.trim().length < 1} className={`${btnPrimary} h-10 max-md:h-11 max-md:shrink-0`}>
          Ask
          <CornerDownLeft {...ic} />
        </button>
      </div>
    </form>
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
            <motion.li key={note.id} data-note={note.id} layout="position" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="grid gap-4 px-5 py-6 max-md:scroll-mb-44 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:px-7">
              <div className="num text-[11px] leading-relaxed text-muted-foreground">
                <div className="text-foreground">Entry {String(note.id).padStart(2, "0")}</div>
                <div>{fmtStamp(note.at)}</div>
              </div>
              <div className="min-w-0">
                <p className="heading text-xl leading-snug">{note.question}</p>
                <Handoff loading={note.answer === null && note.failure === null} skeleton={<AnswerSkeleton />} className="mt-4">
                  {note.answer && <Reply text={note.answer} />}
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
      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 border-t bg-card p-3 shadow-[0_6rem_0_0_var(--card)] md:hidden">
        {composer("kaya-question-phone")}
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
