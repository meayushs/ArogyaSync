import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Pill,X } from 'lucide-react';
import { useCare } from '@/lib/health/care-store';
export function CareDueNotice(){const {due,date}=useCare();const [dismissed,setDismissed]=useState('');if(!due.length||dismissed===date)return null;return <div role="status" className="mb-5 flex items-center gap-3 rounded-2xl border bg-card p-3 text-sm"><Pill size={18} className="shrink-0 text-royal"/><Link to="/daily-care" search={{tab:'reminders'}} className="min-w-0 flex-1 text-foreground underline decoration-border underline-offset-4">{due.length} tablet {due.length===1?'dose is':'doses are'} due. Open your pill schedule.</Link><button type="button" aria-label="Dismiss due reminder for today" className="tap relative grid size-9 shrink-0 place-items-center rounded-full hover:bg-secondary" onClick={()=>setDismissed(date)}><X size={16}/></button></div>;}
