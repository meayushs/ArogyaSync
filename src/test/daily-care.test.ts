import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseVoice, normalizeVoice, voiceValuesSchema, appendSpeechSegment, mergeSpeechResults } from "@/lib/health/voice";
import { medicationSchema, medicationIcs, adherence, dateShift, quietAt, scheduledOn, doseBlock, type Medication } from "@/lib/health/medications";
import { putMedication, dropMedication, logDose, careExportPage, readCare } from "@/lib/care.server";

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({ rows: new Map<string, Row>() }));

// Minimal in-memory Supabase query builder matching care.server.ts calls with strict user_id isolation.
function fakeSupabase() {
  return {
    from: (table: string) => {
      const filters: Array<(r: Row) => boolean> = [];
      let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
      let payload: Row | Row[] | undefined;
      let orderKey: string | undefined;
      let orderAsc = true;
      let limitCount = 10_000;
      let countHead = false;
      let ignoreDupes = false;

      const matches = () =>
        [...state.rows.entries()]
          .filter(([k, r]) => k.startsWith(`${table}:`) && filters.every((fn) => fn(r)));

      const execute = async () => {
        if (op === "insert") {
          const list = Array.isArray(payload) ? payload : [payload!];
          for (const row of list) {
            const key = `${table}:${row["id"]}`;
            if (state.rows.has(key)) return { data: null, error: { code: "23505" }, count: null };
            state.rows.set(key, { ...row });
          }
          return { data: list, error: null, count: list.length };
        }
        if (op === "upsert") {
          const list = Array.isArray(payload) ? payload : [payload!];
          for (const row of list) {
            const key = `${table}:${row["id"]}`;
            if (ignoreDupes && state.rows.has(key)) continue;
            state.rows.set(key, { ...row });
          }
          return { data: list, error: null, count: list.length };
        }
        const hit = matches();
        if (op === "update") {
          for (const [k, old] of hit) state.rows.set(k, { ...old, ...(payload as Row) });
          return { data: hit.map(([, r]) => ({ ...r, ...(payload as Row) })), error: null, count: hit.length };
        }
        if (op === "delete") {
          for (const [k] of hit) state.rows.delete(k);
          return { data: hit.map(([, r]) => r), error: null, count: hit.length };
        }
        const result = hit.map(([, r]) => r);
        if (orderKey) {
          const k = orderKey;
          result.sort((a, b) => String(a[k] ?? "").localeCompare(String(b[k] ?? "")) * (orderAsc ? 1 : -1));
        }
        if (countHead) return { data: null, error: null, count: result.length };
        return { data: result.slice(0, limitCount), error: null, count: result.length };
      };

      const q = {
        select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
          if (opts?.head) countHead = true;
          return q;
        },
        insert: (p: Row | Row[]) => { op = "insert"; payload = p; return q; },
        update: (p: Row) => { op = "update"; payload = p; return q; },
        upsert: (p: Row | Row[], opts?: { ignoreDuplicates?: boolean }) => {
          op = "upsert";
          payload = p;
          ignoreDupes = opts?.ignoreDuplicates === true;
          return q;
        },
        delete: () => { op = "delete"; return q; },
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
        gte: (k: string, v: string) => { filters.push((r) => String(r[k] ?? "") >= v); return q; },
        lte: (k: string, v: string) => { filters.push((r) => String(r[k] ?? "") <= v); return q; },
        gt: (k: string, v: string) => { filters.push((r) => String(r[k] ?? "") > v); return q; },
        order: (k: string, opts?: { ascending?: boolean }) => {
          orderKey = k;
          orderAsc = opts?.ascending !== false;
          return q;
        },
        limit: (n: number) => { limitCount = n; return q; },
        maybeSingle: async () => {
          const res = await execute();
          const arr = (res.data ?? []) as Row[];
          return { data: arr[0] ?? null, error: res.error };
        },
        single: async () => {
          const res = await execute();
          const arr = (res.data ?? []) as Row[];
          return { data: arr[0] ?? null, error: res.error };
        },
        then: (onfulfilled?: (v: unknown) => unknown, onrejected?: (e: unknown) => unknown) =>
          execute().then(onfulfilled, onrejected),
      };
      return q;
    },
  };
}

const db = fakeSupabase() as never;
const m: Medication = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Prescribed tablet",
  dosage: "1 tablet",
  dosePattern: "1-0-1",
  mealTiming: "After meal",
  times: ["08:00", "20:00"],
  startDate: "2026-12-25",
  durationDays: 7,
  notes: "Use as prescribed",
  paused: false,
  sample: false,
};

beforeEach(() => state.rows.clear());

describe("Hindi and Hinglish voice review", () => {
  it("extracts multiple Hinglish readings and fasting context", () =>
    expect(parseVoice("Aaj subah khali pet sugar 104 aur BP 124 by 82 tha")).toEqual({
      glucose: 104,
      glucoseType: "fasting",
      systolic: 124,
      diastolic: 82,
    }));
  it("extracts SpO2 without mistaking the 2 for the value", () =>
    expect(parseVoice("Mera SpO2 98 percent aur pulse 74 hai")).toEqual({ spo2: 98, heartRate: 74 }));
  it("extracts post meal context", () =>
    expect(parseVoice("Khane ke baad sugar 156 aur BP 120 by 80")).toEqual({
      glucose: 156,
      glucoseType: "post",
      systolic: 120,
      diastolic: 80,
    }));
  it("reads Hindi and Devanagari numerals", () =>
    expect(parseVoice("खाली पेट शुगर १०४ और बीपी १२४ बाय ८२, पल्स ७४")).toEqual({
      glucose: 104,
      glucoseType: "fasting",
      systolic: 124,
      diastolic: 82,
      heartRate: 74,
    }));
  it("reads spoken Hindi numbers", () =>
    expect(parseVoice("बीपी एक सौ बीस बाय अस्सी और पल्स चौहत्तर")).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 74,
    }));
  it("reads English numbers and fractions", () =>
    expect(parseVoice("blood pressure one hundred twenty over eighty pulse seventy four")).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 74,
    }));
  it("does not invent missing glucose timing", () => expect(parseVoice("sugar 104")).toEqual({ glucose: 104 }));
  it("rejects implausible readings and extraneous JSON fields", () => {
    expect(parseVoice("BP 900 by 800 and SpO2 200")).toEqual({});
    expect(voiceValuesSchema.safeParse({ glucose: 104, userId: "someone" }).success).toBe(false);
  });
  it("does not save arbitrary numbers without vital labels", () =>
    expect(parseVoice("I walked 120 steps at 80 minutes")).toEqual({}));
  it("retains decimal readings", () =>
    expect(parseVoice("BMI 23.5 sugar 104.2 after meal")).toEqual({
      bmi: 23.5,
      glucose: 104.2,
      glucoseType: "post",
    }));
  it("normalises 120 written in Devanagari", () => expect(normalizeVoice("१२०")).toBe("120"));
  it("deduplicates repeated and cumulative speech recognition results", () => {
    expect(appendSpeechSegment("What is my sugar", "What is my sugar")).toBe("What is my sugar");
    expect(appendSpeechSegment("What is my", "What is my sugar level")).toBe("What is my sugar level");
    expect(appendSpeechSegment("What is my", "is my sugar")).toBe("What is my sugar");
    const androidReplay = [
      { isFinal: true, 0: { transcript: "What is my sugar" } },
      { isFinal: true, 0: { transcript: "What is my sugar" } },
      { isFinal: true, 0: { transcript: "What is my sugar level?" } },
    ];
    expect(mergeSpeechResults("", androidReplay)).toEqual({
      finalText: "What is my sugar level?",
      text: "What is my sugar level?",
      interim: "",
    });
    const desktopSegments = [
      { isFinal: true, 0: { transcript: "What is my sugar" } },
      { isFinal: true, 0: { transcript: "and BP today" } },
      { isFinal: false, 0: { transcript: "and BP today" } },
    ];
    expect(mergeSpeechResults("", desktopSegments)).toEqual({
      finalText: "What is my sugar and BP today",
      text: "What is my sugar and BP today",
      interim: "",
    });
    expect(mergeSpeechResults("Existing note", [{ isFinal: true, 0: { transcript: "my sugar is 110" } }], 500).text).toBe(
      "Existing note my sugar is 110",
    );
  });
});

describe("private medication CRUD and dose logging (Supabase Postgres)", () => {
  it("creates, edits, pauses and deletes only owned schedules", async () => {
    expect(await putMedication(db, "a", m)).toEqual({ ok: true });
    await putMedication(db, "a", { ...m, name: "Updated", paused: true });
    expect(state.rows.get(`medications:${m.id}`)?.["paused"]).toBe(true);
    expect(await dropMedication(db, "b", m.id)).toEqual({ ok: false, reason: "not_found" });
    expect(await dropMedication(db, "a", m.id)).toEqual({ ok: true });
  });
  it("cannot overwrite another user’s medication by id", async () => {
    await putMedication(db, "a", m);
    expect(await putMedication(db, "b", { ...m, name: "Foreign update" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(state.rows.get(`medications:${m.id}`)?.["name"]).toBe(m.name);
  });
  it("isolates adherence actions by verified user", async () => {
    await putMedication(db, "a", m);
    expect(
      await logDose(db, "b", { medicationId: m.id, date: m.startDate, time: "08:00", status: "taken" }),
    ).toEqual({ ok: false, reason: "not_found" });
    expect(state.rows.size).toBe(1);
  });
  it("upserts one dose on retry and can correct Taken to Skip", async () => {
    await putMedication(db, "a", m);
    const a = { medicationId: m.id, date: m.startDate, time: "08:00", status: "taken" as const };
    await logDose(db, "a", a);
    await logDose(db, "a", a);
    expect(state.rows.size).toBe(2);
    const r = await logDose(db, "a", { ...a, status: "skipped" });
    expect(r.ok && r.log.status).toBe("skipped");
  });
  it("snoozes by exactly fifteen minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T08:00:00Z"));
    await putMedication(db, "a", m);
    const r = await logDose(db, "a", { medicationId: m.id, date: m.startDate, time: "08:00", status: "snoozed" });
    expect(r.ok && r.log.snoozedUntil).toBe("2026-12-25T08:15:00.000Z");
    vi.useRealTimers();
  });
  it("rejects doses outside duration or prescribed times and paused schedules", async () => {
    await putMedication(db, "a", m);
    expect(
      (await logDose(db, "a", { medicationId: m.id, date: "2027-01-01", time: "08:00", status: "taken" })).ok,
    ).toBe(false);
    expect(
      (await logDose(db, "a", { medicationId: m.id, date: m.startDate, time: "09:00", status: "taken" })).ok,
    ).toBe(false);
    await putMedication(db, "a", { ...m, paused: true });
    expect(
      (await logDose(db, "a", { medicationId: m.id, date: m.startDate, time: "08:00", status: "taken" })).ok,
    ).toBe(false);
  });
  it("exports no foreign medications", async () => {
    await putMedication(db, "a", m);
    const r = await careExportPage(db, "b", "medications");
    expect(r.ok && r.items).toEqual([]);
  });
  it("preserves today’s pending and taken denominator after pause or deletion", async () => {
    await putMedication(db, "a", m);
    const initial = await readCare(db, "a", m.startDate);
    expect(initial.summary.at(-1)?.total).toBe(2);
    await logDose(db, "a", { medicationId: m.id, date: m.startDate, time: "08:00", status: "taken" });
    await dropMedication(db, "a", m.id);
    const after = await readCare(db, "a", m.startDate);
    expect(after.summary.at(-1)).toEqual({ date: m.startDate, total: 2, taken: 1 });
  });
  it("rejects client-owned identities, invalid times and impossible dates", () => {
    expect(medicationSchema.safeParse({ ...m, userId: "admin" }).success).toBe(false);
    expect(medicationSchema.safeParse({ ...m, times: ["25:00"] }).success).toBe(false);
    expect(medicationSchema.safeParse({ ...m, startDate: "2026-02-30" }).success).toBe(false);
  });
});

describe("quiet care and calendar rules", () => {
  it("counts only Taken as adherence", () => {
    const logs = [
      { id: "1", medicationId: m.id, date: m.startDate, time: "08:00", status: "taken" as const, snoozedUntil: null, updatedAt: "" },
      { id: "2", medicationId: m.id, date: m.startDate, time: "20:00", status: "skipped" as const, snoozedUntil: null, updatedAt: "" },
    ];
    expect(adherence([m], logs, m.startDate).at(-1)).toEqual({ date: m.startDate, taken: 1, total: 2 });
  });
  it("includes both overnight boundaries in quiet hours correctly", () => {
    expect(quietAt("22:00", "22:00", "07:00")).toBe(true);
    expect(quietAt("06:59", "22:00", "07:00")).toBe(true);
    expect(quietAt("07:00", "22:00", "07:00")).toBe(false);
    expect(quietAt("12:00", "12:00", "12:00")).toBe(false);
  });
  it("groups doses and expires after the final day", () => {
    expect(doseBlock("08:00")).toBe("Morning");
    expect(doseBlock("14:00")).toBe("Afternoon");
    expect(doseBlock("20:00")).toBe("Evening");
    expect(doseBlock("22:00")).toBe("Night");
    expect(scheduledOn(m, "2026-12-31")).toBe(true);
    expect(scheduledOn(m, "2027-01-01")).toBe(false);
    expect(dateShift("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("exports recurring events, per-time alarms, CRLF and prescription duration", () => {
    const ics = medicationIcs([m], new Date("2026-12-25T00:00:00Z"));
    expect(ics).toContain("RRULE:FREQ=DAILY;COUNT=7\r\n");
    expect(ics).toContain("DTSTART:20261225T080000");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("omits paused and expired medicines from calendar", () => {
    expect(medicationIcs([{ ...m, paused: true }], new Date("2026-12-25"))).not.toContain("BEGIN:VEVENT");
    expect(medicationIcs([m], new Date("2027-01-02"))).not.toContain("BEGIN:VEVENT");
  });
});
