import { beforeEach,describe,expect,it,vi } from 'vitest';
import { parseVoice,normalizeVoice,voiceValuesSchema,appendSpeechChunk,mergeSpeechResults } from '@/lib/health/voice';
import { medicationSchema,medicationIcs,adherence,dateShift,quietAt,scheduledOn,doseBlock,type Medication } from '@/lib/health/medications';
import { putMedication,dropMedication,logDose,careExportPage,readCare } from '@/lib/care.server';
const state=vi.hoisted(()=>({docs:new Map<string,Record<string,unknown>>()}));
vi.mock('@/lib/mongo.server',()=>({withDb:async(run:(db:unknown)=>unknown)=>run({collection:(name:string)=>({
 findOne:async(q:Record<string,unknown>)=>{const doc=state.docs.get(name+':'+q['_id']);return doc?.['userId']===q['userId']?doc:null;},
 countDocuments:async(q:Record<string,unknown>)=>[...state.docs.entries()].filter(([k,d])=>k.startsWith(name+':')&&d['userId']===q['userId']).length,
 updateOne:async(q:Record<string,unknown>,update:{$set:Record<string,unknown>})=>{const key=name+':'+q['_id'];const old=state.docs.get(key);if(old&&old['userId']!==q['userId'])throw Object.assign(new Error('duplicate key, foreign document'),{code:11000});state.docs.set(key,{_id:q['_id'],...update.$set});return {matchedCount:old?1:0};},
 deleteOne:async(q:Record<string,unknown>)=>{const key=name+':'+q['_id'];const doc=state.docs.get(key);if(doc?.['userId']!==q['userId'])return {deletedCount:0};state.docs.delete(key);return {deletedCount:1};},
 bulkWrite:async(ops:{updateOne:{filter:Record<string,unknown>;update:{$setOnInsert:Record<string,unknown>}}}[])=>{for(const {updateOne:o} of ops){const key=name+':'+o.filter['_id'];if(!state.docs.has(key))state.docs.set(key,o.update.$setOnInsert);}},
 find:(q:Record<string,unknown>)=>({sort(){return this;},limit(){return this;},toArray:async()=>[...state.docs.entries()].filter(([k,d])=>k.startsWith(name+':')&&d['userId']===q['userId']&&(!q['date']||typeof q['date']!=='string'||d['date']===q['date'])).map(([,d])=>d)}),
 })})}));
const m:Medication={id:'00000000-0000-4000-8000-000000000001',name:'Prescribed tablet',dosage:'1 tablet',dosePattern:'1-0-1',mealTiming:'After meal',times:['08:00','20:00'],startDate:'2026-12-25',durationDays:7,notes:'Use as prescribed',paused:false,sample:false};
beforeEach(()=>state.docs.clear());
describe('Hindi and Hinglish voice review',()=>{
 it('extracts multiple Hinglish readings and fasting context',()=>expect(parseVoice('Aaj subah khali pet sugar 104 aur BP 124 by 82 tha')).toEqual({glucose:104,glucoseType:'fasting',systolic:124,diastolic:82}));
 it('extracts SpO2 without mistaking the 2 for the value',()=>expect(parseVoice('Mera SpO2 98 percent aur pulse 74 hai')).toEqual({spo2:98,heartRate:74}));
 it('extracts post meal context',()=>expect(parseVoice('Khane ke baad sugar 156 aur BP 120 by 80')).toEqual({glucose:156,glucoseType:'post',systolic:120,diastolic:80}));
 it('reads Hindi and Devanagari numerals',()=>expect(parseVoice('खाली पेट शुगर १०४ और बीपी १२४ बाय ८२, पल्स ७४')).toEqual({glucose:104,glucoseType:'fasting',systolic:124,diastolic:82,heartRate:74}));
 it('reads spoken Hindi numbers',()=>expect(parseVoice('बीपी एक सौ बीस बाय अस्सी और पल्स चौहत्तर')).toEqual({systolic:120,diastolic:80,heartRate:74}));
 it('reads English numbers and fractions',()=>expect(parseVoice('blood pressure one hundred twenty over eighty pulse seventy four')).toEqual({systolic:120,diastolic:80,heartRate:74}));
 it('does not invent missing glucose timing',()=>expect(parseVoice('sugar 104')).toEqual({glucose:104}));
 it('rejects implausible readings and extraneous JSON fields',()=>{expect(parseVoice('BP 900 by 800 and SpO2 200')).toEqual({});expect(voiceValuesSchema.safeParse({glucose:104,userId:'someone'}).success).toBe(false);});
 it('does not save arbitrary numbers without vital labels',()=>expect(parseVoice('I walked 120 steps at 80 minutes')).toEqual({}));
 it('retains decimal readings',()=>expect(parseVoice('BMI 23.5 sugar 104.2 after meal')).toEqual({bmi:23.5,glucose:104.2,glucoseType:'post'}));
 it('normalises 120 written in Devanagari',()=>expect(normalizeVoice('१२०')).toBe('120'));
 it('deduplicates repeated, cumulative and overlapping speech results across mobile and desktop',()=>{
  const r=(isFinal:boolean,transcript:string)=>({isFinal,0:{transcript}});
  // Desktop/mobile resultIndex reset re-emitting finalized segments
  expect(mergeSpeechResults([r(true,'mera BP 120'),r(true,'by 80')])).toEqual({finalText:'mera BP 120 by 80',interimText:''});
  // Android Chrome duplicate identical finals
  expect(mergeSpeechResults([r(true,'what is my cholesterol'),r(true,'what is my cholesterol')])).toEqual({finalText:'what is my cholesterol',interimText:''});
  // Android Chrome cumulative prefix finals
  expect(mergeSpeechResults([r(true,'mera'),r(true,'mera BP'),r(true,'mera BP 120 hai')])).toEqual({finalText:'mera BP 120 hai',interimText:''});
  // Multi-word overlap across chunks and Hindi Devanagari cumulative prefix
  expect(appendSpeechChunk('hello how are you','how are you today')).toBe('hello how are you today');
  expect(mergeSpeechResults([r(true,'मेरा ब्लड प्रेशर 120 है।'),r(true,'मेरा ब्लड प्रेशर 120 है और शुगर 100 है')])).toEqual({finalText:'मेरा ब्लड प्रेशर 120 है और शुगर 100 है',interimText:''});
  // Strips already-finalized prefix from live interim preview
  expect(mergeSpeechResults([r(true,'mera BP 120'),r(false,'mera BP 120 by 80')])).toEqual({finalText:'mera BP 120',interimText:'by 80'});
  expect(mergeSpeechResults([r(true,'mera BP 120'),r(false,'mera BP 120')])).toEqual({finalText:'mera BP 120',interimText:''});
  // Preserves distinct consecutive sentences and intentional single-word numbers
  expect(mergeSpeechResults([r(true,'BP 120 by 120.'),r(true,'Sugar 95')])).toEqual({finalText:'BP 120 by 120. Sugar 95',interimText:''});
 });
});
describe('private medication CRUD and dose logging',()=>{
 it('creates, edits, pauses and deletes only owned schedules',async()=>{expect(await putMedication('a',m)).toEqual({ok:true});await putMedication('a',{...m,name:'Updated',paused:true});expect(state.docs.get('medications:'+m.id)?.['paused']).toBe(true);expect(await dropMedication('b',m.id)).toEqual({ok:false,reason:'not_found'});expect(await dropMedication('a',m.id)).toEqual({ok:true});});
 it('cannot overwrite another user’s medication by id',async()=>{await putMedication('a',m);expect(await putMedication('b',{...m,name:'Foreign update'})).toEqual({ok:false,reason:'not_found'});expect(state.docs.get('medications:'+m.id)?.['name']).toBe(m.name);});
 it('isolates adherence actions by verified user',async()=>{await putMedication('a',m);expect(await logDose('b',{medicationId:m.id,date:m.startDate,time:'08:00',status:'taken'})).toEqual({ok:false,reason:'not_found'});expect(state.docs.size).toBe(1);});
 it('upserts one dose on retry and can correct Taken to Skip',async()=>{await putMedication('a',m);const a={medicationId:m.id,date:m.startDate,time:'08:00',status:'taken' as const};await logDose('a',a);await logDose('a',a);expect(state.docs.size).toBe(2);const r=await logDose('a',{...a,status:'skipped'});expect(r.ok&&r.log.status).toBe('skipped');});
 it('snoozes by exactly fifteen minutes',async()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-25T08:00:00Z'));await putMedication('a',m);const r=await logDose('a',{medicationId:m.id,date:m.startDate,time:'08:00',status:'snoozed'});expect(r.ok&&r.log.snoozedUntil).toBe('2026-12-25T08:15:00.000Z');vi.useRealTimers();});
 it('rejects doses outside duration or prescribed times and paused schedules',async()=>{await putMedication('a',m);expect((await logDose('a',{medicationId:m.id,date:'2027-01-01',time:'08:00',status:'taken'})).ok).toBe(false);expect((await logDose('a',{medicationId:m.id,date:m.startDate,time:'09:00',status:'taken'})).ok).toBe(false);await putMedication('a',{...m,paused:true});expect((await logDose('a',{medicationId:m.id,date:m.startDate,time:'08:00',status:'taken'})).ok).toBe(false);});
 it('exports no foreign medications',async()=>{await putMedication('a',m);const r=await careExportPage('b','medications');expect(r.ok&&r.items).toEqual([]);});
 it('preserves today’s pending and taken denominator after pause or deletion',async()=>{
  await putMedication('a',m);
  const db={collection:(name:string)=>({find:(q:Record<string,unknown>)=>({limit(){return this;},toArray:async()=>[...state.docs.entries()].filter(([k,d])=>k.startsWith(name+':')&&d['userId']===q['userId']).map(([,d])=>d)}),findOne:async()=>null,bulkWrite:async(ops:{updateOne:{filter:Record<string,unknown>;update:{$setOnInsert:Record<string,unknown>}}}[])=>{for(const {updateOne:o} of ops){const key=name+':'+o.filter['_id'];if(!state.docs.has(key))state.docs.set(key,o.update.$setOnInsert);}}})};
  const initial=await readCare(db as never,'a',m.startDate);expect(initial.summary.at(-1)?.total).toBe(2);
  await logDose('a',{medicationId:m.id,date:m.startDate,time:'08:00',status:'taken'});
  await dropMedication('a',m.id);
  const after=await readCare(db as never,'a',m.startDate);expect(after.summary.at(-1)).toEqual({date:m.startDate,total:2,taken:1});
 });
 it('rejects client-owned identities, invalid times and impossible dates',()=>{expect(medicationSchema.safeParse({...m,userId:'admin'}).success).toBe(false);expect(medicationSchema.safeParse({...m,times:['25:00']}).success).toBe(false);expect(medicationSchema.safeParse({...m,startDate:'2026-02-30'}).success).toBe(false);});
});
describe('quiet care and calendar rules',()=>{
 it('counts only Taken as adherence',()=>{const logs=[{id:'1',medicationId:m.id,date:m.startDate,time:'08:00',status:'taken' as const,snoozedUntil:null,updatedAt:''},{id:'2',medicationId:m.id,date:m.startDate,time:'20:00',status:'skipped' as const,snoozedUntil:null,updatedAt:''}];expect(adherence([m],logs,m.startDate).at(-1)).toEqual({date:m.startDate,taken:1,total:2});});
 it('includes both overnight boundaries in quiet hours correctly',()=>{expect(quietAt('22:00','22:00','07:00')).toBe(true);expect(quietAt('06:59','22:00','07:00')).toBe(true);expect(quietAt('07:00','22:00','07:00')).toBe(false);expect(quietAt('12:00','12:00','12:00')).toBe(false);});
 it('groups doses and expires after the final day',()=>{expect(doseBlock('08:00')).toBe('Morning');expect(doseBlock('14:00')).toBe('Afternoon');expect(doseBlock('20:00')).toBe('Evening');expect(doseBlock('22:00')).toBe('Night');expect(scheduledOn(m,'2026-12-31')).toBe(true);expect(scheduledOn(m,'2027-01-01')).toBe(false);expect(dateShift('2026-12-31',1)).toBe('2027-01-01');});
 it('exports recurring events, per-time alarms, CRLF and prescription duration',()=>{const ics=medicationIcs([m],new Date('2026-12-25T00:00:00Z'));expect(ics).toContain('RRULE:FREQ=DAILY;COUNT=7\r\n');expect(ics).toContain('DTSTART:20261225T080000');expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);});
 it('omits paused and expired medicines from calendar',()=>{expect(medicationIcs([{...m,paused:true}],new Date('2026-12-25'))).not.toContain('BEGIN:VEVENT');expect(medicationIcs([m],new Date('2027-01-02'))).not.toContain('BEGIN:VEVENT');});
 it('escapes calendar injection and folds UTF-8 lines within RFC limits',()=>{const ics=medicationIcs([{...m,name:'Tablet, A; B\nBEGIN:VEVENT',notes:'हिन्दी'.repeat(80)}],new Date('2026-12-25'));expect(ics).toContain('Tablet\\, A\\; B\\nBEGIN:VEVENT');for(const line of ics.split('\r\n'))expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);});
});
