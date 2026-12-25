import { useEffect,useRef,useState } from 'react';
import { Mic,Square } from 'lucide-react';
import { IconMorph } from '@/components/craft/IconMorph';
import { TactileRadio } from '@/components/craft/TactileRadio';
import { VOICE_SAMPLES } from '@/lib/health/voice';
import { btnQuiet,inputCls } from './styles';
type Recognition={lang:string;interimResults:boolean;continuous:boolean;onresult:((e:{resultIndex:number;results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>})=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void};
type SpeechWindow=Window & {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
/** Browser capture and editable fallback share the same transcript. No automatic submission. */
export function SpeechInput({text,onText,samples=true}:{text:string;onText:(s:string)=>void;samples?:boolean}) {
 const [language,setLanguage]=useState('hinglish');const [supported,setSupported]=useState(false);const [listening,setListening]=useState(false);const [interim,setInterim]=useState('');const [problem,setProblem]=useState('');const recognition=useRef<Recognition|null>(null);const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{const w=window as SpeechWindow;setSupported(!!(w.SpeechRecognition||w.webkitSpeechRecognition));return()=>{recognition.current?.abort();if(timer.current)clearTimeout(timer.current);};},[]);
 const stop=()=>{recognition.current?.stop();setListening(false);if(timer.current)clearTimeout(timer.current);};
 const start=()=>{const w=window as SpeechWindow;const C=w.SpeechRecognition||w.webkitSpeechRecognition;if(!C)return;recognition.current?.abort();const r=new C();recognition.current=r;r.lang=language==='hindi'?'hi-IN':'en-IN';r.interimResults=true;r.continuous=true;const base=text.trim();let final='';setProblem('');setInterim('');r.onresult=e=>{if(recognition.current!==r)return;let draft='';for(let i=e.resultIndex;i<e.results.length;i++){const result=e.results[i];if(!result)continue;if(result.isFinal)final+=' '+result[0].transcript;else draft+=' '+result[0].transcript;}onText((base+' '+final).trim().slice(0,1000));setInterim(draft.trim());};r.onerror=e=>{if(recognition.current!==r)return;setProblem(e.error==='not-allowed'?'Microphone access was not granted. Type below or choose a sample phrase.':'Speech capture stopped. You can edit the transcript or try again.');setListening(false);};r.onend=()=>{if(recognition.current!==r)return;setListening(false);setInterim('');if(timer.current)clearTimeout(timer.current);};try{r.start();setListening(true);timer.current=setTimeout(stop,60000);}catch{setProblem('The microphone could not start. Type below instead.');}};
 return <div className={`grid gap-4 min-w-0 ${listening?'relative z-50 rounded-2xl bg-card p-4':''}`}>
 {listening&&<span aria-hidden="true" className="task-scrim pointer-events-none fixed inset-0 -z-10 bg-scrim"/>}
 <TactileRadio label="Voice language" value={language} onChange={v=>{stop();setLanguage(v);}} options={[{value:'hinglish',label:'Hinglish'},{value:'hindi',label:'हिन्दी'},{value:'english',label:'English'}]}/>
 <div className="flex items-center gap-4"><button type="button" disabled={!supported} aria-pressed={listening} onClick={listening?stop:start} className={`${btnQuiet} min-h-12 shrink-0 ${listening?'ring-2 ring-primary/20':''}`}><IconMorph state={listening?'listening':'idle'}>{listening?<Square size={18}/>:<Mic size={18}/>}</IconMorph> {listening?'Stop listening':'Start listening'}</button><p className="min-w-0 text-xs text-muted-foreground">{supported?'Allow microphone access when asked. Speak clearly, then review the transcript.':'Speech capture is unavailable in this browser. Type below or choose a sample.'}</p></div>
 <p role="status" className="min-h-6 text-sm text-muted-foreground">{listening?(interim||'Listening…'):problem}</p>
 <label className="grid gap-2 text-sm">Editable transcript<textarea aria-label="Editable transcript" className={`${inputCls} h-28 resize-y py-3`} value={text} maxLength={1000} onChange={e=>onText(e.target.value)}/></label>
 {samples&&<div className="grid gap-2"><p className="text-xs text-muted-foreground">Try a sample phrase · nothing is saved yet</p>{VOICE_SAMPLES.map(s=><button key={s} type="button" className={`${btnQuiet} h-auto min-h-11 justify-start py-2 text-left whitespace-normal`} onClick={()=>{stop();onText(s);}}>{s}</button>)}</div>}
 </div>;
}
