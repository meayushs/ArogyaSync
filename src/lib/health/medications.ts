import { z } from "zod";
export const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time such as 08:00.");
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date.").refine((s) => {
  const d = new Date(s + "T12:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}, "Choose a valid date.");
export const medicationSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, "Medicine name is required.").max(80, "Medicine name must be 80 characters or fewer."),
  dosage: z.string().trim().min(1, "Dosage is required.").max(60, "Dosage must be 60 characters or fewer."),
  dosePattern: z.enum(["1-0-1", "1-1-1", "0-0-1", "OD", "BD", "TID", "Custom"]),
  mealTiming: z.enum(["Before meal", "After meal", "Anytime"]),
  times: z
    .array(timeSchema)
    .min(1, "Add at least one reminder time (e.g. 08:00).")
    .max(4, "Add up to 4 reminder times per day.")
    .refine((a) => new Set(a).size === a.length, "Reminder times must be different."),
  startDate: dateSchema,
  durationDays: z
    .number({ message: "Enter duration in days (1–365)." })
    .int("Duration must be a whole number of days.")
    .min(1, "Duration must be at least 1 day.")
    .max(365, "Duration cannot exceed 365 days."),
  notes: z.string().trim().max(300, "Notes must be 300 characters or fewer."),
  paused: z.boolean(),
  sample: z.boolean().default(false),
  stockCount: z
    .number({ message: "Enter a valid stock count." })
    .min(0, "Stock count cannot be negative.")
    .max(5000, "Stock count cannot exceed 5,000.")
    .nullable()
    .optional(),
  unitsPerDose: z
    .number({ message: "Enter units per dose." })
    .gt(0, "Units per dose must be greater than 0.")
    .max(20, "Units per dose cannot exceed 20.")
    .default(1)
    .optional(),
  lowStockDays: z
    .number({ message: "Enter alert lead days (1–30)." })
    .int("Low-stock alert days must be a whole number.")
    .min(1, "Low-stock alert must be at least 1 day.")
    .max(30, "Low-stock alert cannot exceed 30 days.")
    .default(5)
    .optional(),
  expiryDate: dateSchema.nullable().optional(),
  isPrn: z.boolean().default(false).optional(),
  mealAnchor: z.enum(["breakfast", "lunch", "dinner"]).nullable().optional(),
  mealOffsetMinutes: z
    .number({ message: "Enter meal delay in minutes (0–120)." })
    .int("Meal delay must be a whole number of minutes.")
    .min(0, "Meal delay cannot be negative.")
    .max(120, "Meal delay cannot exceed 120 minutes.")
    .default(20)
    .optional(),
}).strict();

const RAW_ZOD_RE = /^(Too small|Too big|Invalid (input|string|number|type|date|enum)|Expected )/i;
const FIELD_FALLBACK: Record<string, string> = {
  name: "Medicine name is required.",
  dosage: "Dosage is required.",
  times: "Enter 1 to 4 valid 24-hour times (e.g. 08:00).",
  startDate: "Choose a valid start date.",
  durationDays: "Enter duration as a whole number from 1 to 365 days.",
  stockCount: "Enter a valid tablet count (0–5,000).",
  unitsPerDose: "Units per dose must be between 0.25 and 20.",
  lowStockDays: "Enter low-stock alert days (1–30).",
  expiryDate: "Choose a valid expiry date.",
  mealOffsetMinutes: "Enter a meal delay from 0 to 120 minutes.",
  notes: "Notes must be 300 characters or fewer.",
};

/** Maps Zod issues to clean, field-level UI messages — never leaking raw schema text. */
export function medicationFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    if (out[field]) continue;
    const msg = issue.message?.trim() ?? "";
    out[field] = !msg || RAW_ZOD_RE.test(msg)
      ? (FIELD_FALLBACK[field] ?? "Please check this field.")
      : msg;
  }
  return out;
}
export type Medication=z.infer<typeof medicationSchema>;
export const doseActionSchema=z.object({ medicationId:z.string().uuid(), date:dateSchema, time:timeSchema, status:z.enum(["taken","skipped","snoozed"]) }).strict();
export type DoseAction=z.infer<typeof doseActionSchema>;
export type DoseLog=Omit<DoseAction,"status"> & { status: DoseAction["status"] | "pending" } & { id:string; snoozedUntil:string|null; updatedAt:string; takenAt?:string|null; stockDecremented?:boolean };
export const reminderSettingsSchema=z.object({ enabled:z.boolean(), quietStart:timeSchema, quietEnd:timeSchema }).strict();
export const DEFAULT_REMINDERS={enabled:false,quietStart:"22:00",quietEnd:"07:00"};
export const PATTERNS: Record<Medication['dosePattern'],string[]>={"1-0-1":["08:00","20:00"],"1-1-1":["08:00","14:00","20:00"],"0-0-1":["20:00"],OD:["08:00"],BD:["08:00","20:00"],TID:["08:00","14:00","20:00"],Custom:["08:00"]};
export function localDate(d=new Date()) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
export function dateShift(date:string,days:number) { const d=new Date(date+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10); }
export function scheduledOn(m:Medication,date:string) { return !m.paused && date>=m.startDate && date<dateShift(m.startDate,m.durationDays); }
export function doseId(userId:string,medicationId:string,date:string,time:string) { return `${userId}:${medicationId}:${date}:${time}`; }
export function quietAt(time:string,start:string,end:string) { return start===end ? false : start<end ? time>=start && time<end : time>=start || time<end; }
export function doseBlock(time:string) { const h=Number(time.slice(0,2)); return h<12 ? 'Morning' : h<17 ? 'Afternoon' : h<21 ? 'Evening' : 'Night'; }
export function adherence(medications:Medication[],logs:DoseLog[],date:string) {
  return Array.from({length:7},(_,i)=>{ const day=dateShift(date,i-6); const planned=medications.flatMap(m=>scheduledOn(m,day)?m.times.map(time=>({id:m.id,time})):[]); const taken=logs.filter(l=>l.date===day&&l.status==='taken').length;
    // Completed historical logs remain in the denominator when a schedule is later paused/edited/deleted.
    const keys=new Set([...planned.map(p=>p.id+':'+p.time),...logs.filter(l=>l.date===day).map(l=>l.medicationId+':'+l.time)]);
    return {date:day,taken,total:keys.size}; });
}
function escapeIcs(s:string) { return s.replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,'); }
/** Floating local calendar times follow the importing calendar's timezone and DST. */
export function medicationIcs(medications:Medication[],now=new Date()) {
  const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ArogyaSync//Daily care//EN','CALSCALE:GREGORIAN'];
  for(const m of medications.filter(m=>!m.paused)) for(const time of m.times) {
    const today=localDate(now); const start=today>m.startDate?today:m.startDate; const end=dateShift(m.startDate,m.durationDays);
    if(start>=end) continue;
    const count=Math.round((new Date(end+'T12:00:00Z').getTime()-new Date(start+'T12:00:00Z').getTime())/86400000);
    lines.push('BEGIN:VEVENT',`UID:${m.id}-${time.replace(':','')}-${start}@arogyasync.app`,`DTSTAMP:${stamp}`,`DTSTART:${start.replaceAll('-','')}T${time.replace(':','')}00`,`DURATION:PT5M`,`RRULE:FREQ=DAILY;COUNT=${count}`,`SUMMARY:${escapeIcs(m.name+' '+m.dosage)}`,`DESCRIPTION:${escapeIcs(m.mealTiming+'. '+m.notes+(m.sample?' (Sample schedule)':''))}`,'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY',`DESCRIPTION:${escapeIcs('Tablet reminder: '+m.name)}`,'END:VALARM','END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  // RFC 5545 folds by UTF-8 octets, not JS characters.
  return lines.map(line=>{const chunks:string[]=[];let part='';let size=0;for(const c of line){const bytes=new TextEncoder().encode(c).length;if(size+bytes>73){chunks.push(part);part=' ';size=1;}part+=c;size+=bytes;}chunks.push(part);return chunks.join('\r\n');}).join('\r\n')+'\r\n';
}
