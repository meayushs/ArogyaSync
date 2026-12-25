import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/app/AppShell';
import { PillReminders } from '@/components/app/PillReminders';
export const Route=createFileRoute('/_authenticated/pills')({head:()=>({meta:[{title:'Pill Reminders — ArogyaSync'},{name:'description',content:'Review your prescribed tablet schedule, track doses and export quiet daily calendar reminders.'},{property:'og:title',content:'Pill Reminders — ArogyaSync'},{property:'og:description',content:'Private tablet schedules and daily dose tracking.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:PillsPage});
function PillsPage(){return <div><PageHeader eyebrow="Daily care" title="Pill Reminders" lead="Your prescription, organised into a quiet daily schedule."/><PillReminders/></div>;}
