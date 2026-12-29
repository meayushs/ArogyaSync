import { z } from "zod";
export const timeSchema=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use a time such as 08:00.");
export const dateSchema=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{ const d=new Date(s+'T12:00:00Z'); return !isNaN(d.getTime()) && d.toISOString().slice(0,10)===s; },"Choose a valid date.");
export const medicationSchema=z.object({ id:z.string().uuid(), name:z.string().trim().min(1).max(80), dosage:z.string().trim().min(1).max(60), dosePattern:z.enum(["1-0-1","1-1-1","0-0-1","OD","BD","TID","Custom"]), mealTiming:z.enum(["Before meal","After meal","Anytime"]), times:z.array(timeSchema).min(1).max(4).refine(a=>new Set(a).size===a.length,"Reminder times must be different."), startDate:dateSchema, durationDays:z.number().int().min(1).max(365), notes:z.string().trim().max(300), paused:z.boolean(), sample:z.boolean().default(false), stockCount:z.number().min(0).max(5000).nullable().optional(), unitsPerDose:z.number().gt(0).max(20).default(1).optional(), lowStockDays:z.number().int().min(1).max(30).default(5).optional(), expiryDate:dateSchema.nullable().optional(), isPrn:z.boolean().default(false).optional(), mealAnchor:z.enum(["breakfast","lunch","dinner"]).nullable().optional(), mealOffsetMinutes:z.number().int().min(0).max(120).default(20).optional() }).strict();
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
