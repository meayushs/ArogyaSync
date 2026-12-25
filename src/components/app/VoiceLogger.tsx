import { useState,useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useServerFn } from '@tanstack/react-start';
import { useMutation } from '@tanstack/react-query';
import { TactileRadio } from '@/components/craft/TactileRadio';
import { parseVoice,voiceValuesSchema,type VoiceValues } from '@/lib/health/voice';
import { extractVoiceValues } from '@/lib/voice.functions';
import { newId,useHealth } from '@/lib/health/store';
import { systolicZone,heartRateZone,glucoseZone,METRICS } from '@/lib/health/zones';
import { validateVitals } from './VitalsForm';
import { SpeechInput } from './SpeechInput';
import { ZoneBadge } from './ZoneBadge';
import { btnPrimary,btnQuiet,inputCls } from './styles';
const FIELDS=[['systolic','Systolic','mmHg'],['diastolic','Diastolic','mmHg'],['glucose','Blood sugar','mg/dL'],['heartRate','Pulse','bpm'],['spo2','SpO2','%'],['bmi','BMI','kg/m²']] as const;
export function VoiceLogger(){
 const reduced=useReducedMotion();const {addEntry}=useHealth();const [text,setText]=useState('');const [values,setValues]=useState<VoiceValues|null>(null);const [problem,setProblem]=useState('');const [saved,setSaved]=useState(false);const [saving,setSaving]=useState(false);const extract=useServerFn(extractVoiceValues);const currentText=useRef(text);currentText.current=text;
 const check=useMutation({mutationFn:async(captured:string)=>{const local=parseVoice(captured);setValues(local);return extract({data:{text:captured}});},onSuccess:(r,captured)=>{if(currentText.current!==captured)return;if(r.ok)setValues(v=>({...r.values,...v}));else setProblem(r.message);},onError:(_e,captured)=>{if(currentText.current!==captured)return;setProblem('The extra language check is unavailable. Review the values detected on your device.');}});
 const save=async()=>{if(!values)return;const parsed=voiceValuesSchema.safeParse(values);const error=parsed.success?validateVitals(values):'Correct the values before saving.';if(error){setProblem(error);return;}if(values.glucose!==undefined&&!values.glucoseType){setProblem('Choose fasting or post-meal timing before saving blood sugar.');return;}setSaving(true);const ok=await addEntry({id:newId(),kind:'vitals',at:new Date().toISOString(),...Object.fromEntries(Object.entries(values).filter(([,v])=>v!==undefined)),note:'Voice logging, reviewed'});setSaving(false);if(!ok){setProblem('The reading could not be saved. Your review is still here to retry.');return;}setValues(null);setText('');setSaved(true);setProblem('');};
 return <div className="grid gap-7 lg:grid-cols-2"><div className="min-w-0"><h2 className="text-xl font-semibold">Speak a reading</h2><p className="mt-2 mb-5 text-sm text-muted-foreground">Hindi, Hinglish or English. Check every number before it reaches your records.</p><SpeechInput text={text} onText={v=>{setText(v);setValues(null);setSaved(false);setProblem('');}}/><button type="button" className={`${btnPrimary} mt-5`} disabled={!text.trim()||check.isPending} onClick={()=>{setProblem('');check.mutate(text);}}>{check.isPending?'Checking language…':'Review readings'}</button></div>
 <motion.div layout="position" transition={{duration:reduced?0:0.2}} className="grid content-start gap-4 rounded-2xl border p-5 min-w-0"><h2 className="text-lg font-semibold">Review before saving</h2><p className="text-sm text-muted-foreground">Only detected readings appear. Edit your transcript if a reading is missing.</p>{saved&&<p role="status">Reviewed reading saved.</p>}
 {values&&FIELDS.filter(([k])=>values[k]!==undefined).map(([key,label,unit])=>{const n=values[key];const zone=n===undefined?null:key==='systolic'?systolicZone(n):key==='heartRate'?heartRateZone(n):key==='spo2'||key==='bmi'?METRICS[key].zone(n):key==='glucose'&&values.glucoseType?glucoseZone(n,values.glucoseType):null;return <div data-milestone-reveal key={key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b pb-3"><label className="text-sm" htmlFor={'voice-'+key}>{label} <span className="text-xs text-muted-foreground">{unit}</span></label>{zone&&<ZoneBadge zone={zone}/>}<input id={'voice-'+key} aria-label={'Review '+label} type="number" inputMode="decimal" className={`${inputCls} col-span-2`} value={n??''} onChange={e=>{const next={...values};if(e.target.value==='')delete next[key];else next[key]=Number(e.target.value);setValues(next);}}/></div>;})}
 {values?.glucose!==undefined&&<TactileRadio label="Voice glucose timing" value={values.glucoseType??''} onChange={v=>{if(v==='fasting'||v==='post')setValues({...values,glucoseType:v});}} options={[{value:'fasting' as const,label:'Fasting'},{value:'post' as const,label:'Post-meal'}]}/>}
 {values&&!FIELDS.some(([k])=>values[k]!==undefined)&&<p>No readings detected. Try “BP 120 by 80” or edit the transcript.</p>}
 <p role="alert" className="text-sm text-zone-borderline">{problem}</p>{values&&<button type="button" className={btnPrimary} disabled={check.isPending||saving} onClick={()=>void save()}>{saving?'Saving…':'Save reviewed reading'}</button>}<button type="button" className={btnQuiet} onClick={()=>{setValues(null);setText('');setProblem('');}}>Clear transcript</button>
 </motion.div></div>;
}
