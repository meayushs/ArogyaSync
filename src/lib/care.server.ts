import type { Db } from "mongodb";
import { withDb } from "./mongo.server";
import { attempt } from "./records.server";
import { adherence, dateShift, doseId, scheduledOn, DEFAULT_REMINDERS, type Medication, type DoseAction, type DoseLog } from "./health/medications";
type MedDoc=Medication & {_id:string;userId:string};
type LogDoc=DoseLog & {_id:string;userId:string};
export async function readCare(db:Db,userId:string,date:string) {
  const medications=await db.collection<MedDoc>('medications').find({userId}).limit(100).toArray();
  const docs=await db.collection<LogDoc>('medication_logs').find({userId,date:{$gte:dateShift(date,-6),$lte:date}}).limit(2800).toArray();
  const logs=docs.map(({_id:_i,userId:_u,...log})=>log);
  // Snapshot today's planned doses once, so pausing/deleting a medicine cannot erase today's denominator.
  const known = new Set(logs.map(l=>l.id));
  const pending: LogDoc[] = [];
  for (const m of medications.filter(m=>scheduledOn(m,date))) for (const time of m.times) {
    const id=doseId(userId,m.id,date,time);
    if(!known.has(id))pending.push({_id:id,userId,id,medicationId:m.id,date,time,status:'pending',snoozedUntil:null,updatedAt:new Date().toISOString()});
  }
  if(pending.length) {
    await db.collection<LogDoc>('medication_logs').bulkWrite(pending.map(doc=>({updateOne:{filter:{_id:doc._id,userId},update:{$setOnInsert:doc},upsert:true}})));
    // Re-read after upsert: a concurrent Taken action must win over this read's pending snapshot.
    const latest = await db.collection<LogDoc>('medication_logs').find({userId,date}).limit(400).toArray();
    logs.splice(0,logs.length,...logs.filter(l=>l.date!==date),...latest.map(({_id:_i,userId:_u,...log})=>log));
  }
  const meds=medications.map(({_id:_i,userId:_u,...m})=>m);
  const profile=await db.collection('users').findOne({userId},{projection:{reminders:1}});
  return {medications:meds,logs,summary:adherence(meds,logs,date),reminders:profile?.['reminders'] ?? DEFAULT_REMINDERS};
}
export const loadCare=(userId:string,date:string)=>attempt(()=>withDb(async db=>({ok:true,...await readCare(db,userId,date)})));
export const putMedication=(userId:string,m:Medication)=>attempt<{}>(()=>withDb(async db=>{
  const col=db.collection<MedDoc>('medications');
  const existing=await col.findOne({_id:m.id,userId});
  if(!existing && await col.countDocuments({userId},{limit:100})>=100) return {ok:false,reason:'already_saved'} as const;
  // User identity is never taken from the medication payload. A foreign id cannot be overwritten.
  try { await col.updateOne({_id:m.id,userId},{$set:{...m,userId}},{upsert:true}); }
  catch (error) { if(typeof error==='object' && error!==null && 'code' in error && error.code===11000)return {ok:false,reason:'not_found'} as const; throw error; }
  return {ok:true} as const;
}));
export const dropMedication=(userId:string,id:string)=>attempt(()=>withDb(async db=>{
  const result=await db.collection<MedDoc>('medications').deleteOne({_id:id,userId});
  return result.deletedCount ? {ok:true} as const : {ok:false,reason:'not_found'} as const;
}));
export const logDose=(userId:string,action:DoseAction)=>attempt<{log:DoseLog}>(()=>withDb(async db=>{
  const m=await db.collection<MedDoc>('medications').findOne({_id:action.medicationId,userId});
  if(!m || !scheduledOn(m,action.date) || !m.times.includes(action.time)) return {ok:false,reason:'not_found'} as const;
  const now=new Date();
  const log:DoseLog={...action,id:doseId(userId,m.id,action.date,action.time),snoozedUntil:action.status==='snoozed'?new Date(now.getTime()+900000).toISOString():null,updatedAt:now.toISOString()};
  await db.collection<LogDoc>('medication_logs').updateOne({_id:log.id,userId},{$set:{...log,userId}},{upsert:true});
  return {ok:true,log} as const;
}));
export const careExportPage=(userId:string,collection:'medications'|'medication_logs',cursor?:string)=>attempt(()=>withDb(async db=>{
  const docs=await db.collection<MedDoc|LogDoc>(collection).find({userId,...(cursor?{_id:{$gt:cursor}}:{})}).sort({_id:1}).limit(101).toArray();
  const page=docs.slice(0,100); return {ok:true,items:page.map(({_id:_i,userId:_u,...v})=>v),nextCursor:docs.length>100?page.at(-1)?._id ?? null:null} as const;
}));
