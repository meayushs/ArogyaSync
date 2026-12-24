import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "framer-motion";
import { CornerDownLeft, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { Bone, Handoff } from "@/components/craft/Handoff";
import { fmtStamp } from "@/lib/health/format";
import { FAILURE_TEXT, failureFrom, type KayaAnswer, type KayaFailure } from "@/lib/health/kaya";
import { askKaya } from "@/lib/kaya.functions";
import { spring } from "@/lib/motion";
import { btnPrimary, btnQuiet, ic } from "./styles";
import { SectionHeader } from "./SectionHeader";

interface NoteEntry {
  id: number;
  at: string;
  question: string;
  answer: KayaAnswer | null;
  failure: KayaFailure | null;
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

  const run = async (id: number, question: string) => {
    setBusy(true);
    setNotes((list) => list.map((n) => (n.id === id ? { ...n, answer: null, failure: null } : n)));
    const [result] = await Promise.all([
      ask({ data: { question } }).catch((error: unknown) => ({ ok: false, reason: failureFrom(error) }) as const),
      pause(500),
    ]);
    setNotes((list) =>
      list.map((n) => (n.id === id ? (result.ok ? { ...n, answer: result.answer, failure: null } : { ...n, answer: null, failure: result.reason }) : n)),
    );
    setBusy(false);
  };

  const submit = async (raw: string) => {
    const question = raw.trim().slice(0, 500);
    if (question.length < 2 || busy) return;
    counter.current += 1;
    const id = counter.current;
    setText("");
    setNotes((list) => [{ id, at: new Date().toISOString(), question, answer: null, failure: null }, ...list]);
    await run(id, question);
  };

  return (
    <section aria-labelledby="notebook-title" className="surface overflow-hidden">
      <header className="border-b px-5 py-5 sm:px-6">
        <SectionHeader
          id="notebook-title"
          title="Ask about your day-to-day care"
          subtitle="Consultation notebook, answered from your own record"
        />
        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(text);
          }}
        >
          <label htmlFor="kaya-question" className="sr-only">
            Your question
          </label>
          <div className="flex items-end gap-2 rounded-xl border border-input bg-card p-2 focus-within:border-primary">
            <textarea
              id="kaya-question"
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
              placeholder="Write your question as you would ask your doctor"
              className="min-h-12 flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] leading-relaxed outline-hidden placeholder:text-muted-foreground/70"
            />
            <button type="submit" disabled={busy || text.trim().length < 2} className={`${btnPrimary} h-10`}>
              Ask
              <CornerDownLeft {...ic} />
            </button>
          </div>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => void submit(s)}
              className="rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground outline-hidden transition-colors hover:border-primary/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>
      </header>

      {notes.length === 0 && (
        <p className="px-5 py-10 text-sm leading-relaxed text-muted-foreground sm:px-7">
          No questions yet. Every answer is written by KayaSaiyam AI from the latest values in your own record, across all seven panels.
        </p>
      )}
      <ol className="divide-y">
        <AnimatePresence initial={false}>
          {notes.map((note) => (
            <motion.li key={note.id} layout="position" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="grid gap-4 px-5 py-6 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:px-7">
              <div className="num text-[11px] leading-relaxed text-muted-foreground">
                <div className="text-foreground">Entry {String(note.id).padStart(2, "0")}</div>
                <div>{fmtStamp(note.at)}</div>
              </div>
              <div className="min-w-0">
                <p className="heading text-xl leading-snug">{note.question}</p>
                <Handoff loading={note.answer === null && note.failure === null} skeleton={<AnswerSkeleton />} className="mt-4">
                  {note.answer && <Answer answer={note.answer} />}
                  {note.failure && (
                    <div role="alert" className="grid gap-3 rounded-lg border border-zone-danger/30 bg-zone-danger-tint px-4 py-3 text-sm">
                      <p className="text-zone-danger">{FAILURE_TEXT[note.failure]}</p>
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
    </section>
  );
}

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5 border-l-2 border-border pl-4">
      <div className="eyebrow">{label}</div>
      {children}
    </div>
  );
}

function Answer({ answer }: { answer: KayaAnswer }) {
  return (
    <div className="grid gap-5 text-[15px] leading-relaxed">
      <Block label="What this means">
        <p>{answer.meaning}</p>
      </Block>
      <Block label="What to do today">
        <ol className="grid gap-1.5">
          {answer.today.map((step, i) => (
            <li key={i} className="grid grid-cols-[1.5rem_minmax(0,1fr)]">
              <span className="num text-xs leading-[1.7rem] text-muted-foreground">{i + 1}.</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </Block>
      <Block label="When to see your doctor">
        <p>{answer.doctor}</p>
      </Block>
      <p className="text-xs text-muted-foreground">
        Answered by KayaSaiyam AI using your recorded values. Not a diagnosis.
      </p>
    </div>
  );
}

function AnswerSkeleton() {
  return (
    <div className="grid gap-5">
      <div className="grid gap-2 border-l-2 border-border pl-4">
        <Bone className="h-3 w-28" />
        <Bone className="w-full" />
        <Bone className="w-11/12" />
        <Bone className="w-3/5" />
      </div>
      <div className="grid gap-2 border-l-2 border-border pl-4">
        <Bone className="h-3 w-32" />
        <Bone className="w-full" />
        <Bone className="w-10/12" />
        <Bone className="w-11/12" />
      </div>
      <div className="grid gap-2 border-l-2 border-border pl-4">
        <Bone className="h-3 w-40" />
        <Bone className="w-full" />
        <Bone className="w-2/3" />
      </div>
    </div>
  );
}
