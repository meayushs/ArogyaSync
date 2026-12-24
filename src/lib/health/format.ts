import { format, isToday, isYesterday } from "date-fns";
import type { Entry } from "./types";
import { sleepText } from "./watch";
import { METRICS } from "./zones";

export function fmtDate(iso: string) {
  return format(new Date(iso), "dd MMM yyyy");
}
export function fmtTime(iso: string) {
  return format(new Date(iso), "h:mm a").toLowerCase();
}
export function fmtDay(iso: string) {
  const d = new Date(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, "EEE, dd MMM");
}
export function fmtStamp(iso: string) {
  return `${fmtDay(iso)}, ${fmtTime(iso)}`;
}

export function entryTitle(e: Entry): string {
  if (e.kind !== "vitals") return e.title;
  const parts: string[] = [];
  if (e.systolic !== undefined) parts.push(`BP ${e.systolic}/${e.diastolic ?? "–"}`);
  if (e.glucose !== undefined) parts.push(`Glucose ${e.glucose} ${e.glucoseType === "post" ? "post-meal" : "fasting"}`);
  if (e.heartRate !== undefined && parts.length < 2) parts.push(`HR ${e.heartRate}`);
  if (e.spo2 !== undefined && parts.length < 2) parts.push(`SpO2 ${e.spo2}%`);
  if (e.bmi !== undefined && parts.length < 2) parts.push(`BMI ${e.bmi}`);
  if (e.steps !== undefined && parts.length < 2) parts.push(`${e.steps} steps`);
  if (e.sleepMinutes !== undefined && parts.length < 2) parts.push(`Sleep ${sleepText(e.sleepMinutes)}`);
  return parts.join(" · ") || "Vitals";
}

export function entrySummary(e: Entry): string {
  if (e.kind === "vitals") {
    const bits = [entryTitle(e)];
    if (e.heartRate !== undefined) bits.push(`Heart rate ${e.heartRate} bpm`);
    if (e.spo2 !== undefined) bits.push(`SpO2 ${e.spo2}%`);
    if (e.bmi !== undefined) bits.push(`BMI ${e.bmi}`);
    if (e.steps !== undefined) bits.push(`${e.steps} steps`);
    if (e.sleepMinutes !== undefined) bits.push(`Sleep ${sleepText(e.sleepMinutes)}`);
    if (e.via === "watch") bits.push("watch");
    if (e.note) bits.push(e.note);
    return `${fmtDate(e.at)} ${fmtTime(e.at)} — ${bits.join(", ")}`;
  }
  const metrics = e.metrics.map((m) => `${METRICS[m.key].label} ${m.value} ${METRICS[m.key].unit}`);
  if (e.heartRate !== undefined) metrics.unshift(`Heart rate ${e.heartRate} bpm`);
  if (e.systolic !== undefined) metrics.unshift(`BP ${e.systolic}/${e.diastolic ?? "–"} mmHg`);
  return `${fmtDate(e.at)} — ${e.title} (${e.source}): ${metrics.join(", ")}`;
}

export function entrySearchText(e: Entry): string {
  return entrySummary(e).toLowerCase() + (e.kind === "vitals" ? " vitals reading" : ` ${e.kind} report`);
}
