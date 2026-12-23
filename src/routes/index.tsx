import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Languages, Pill } from "lucide-react";
import { useMemo } from "react";
import { PageSkeleton } from "@/components/app/AppShell";
import { ExportPdfButton } from "@/components/app/ExportPdfButton";
import { BandLegend, TrendChart } from "@/components/app/TrendChart";
import { ZoneBadge, zoneText } from "@/components/app/ZoneBadge";
import { btnQuiet, ic } from "@/components/app/styles";
import { LiquidHeart } from "@/components/craft/LiquidHeart";
import { VelocityTilt } from "@/components/craft/VelocityTilt";
import { fmtDay, fmtStamp, fmtTime } from "@/lib/health/format";
import { PATIENT } from "@/lib/health/seed";
import { isVitals } from "@/lib/health/snapshot";
import { useHealth } from "@/lib/health/store";
import type { Zone } from "@/lib/health/types";
import { systolicZone } from "@/lib/health/zones";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Overview — ArogyaSync" },
      { name: "description", content: "Today's blood pressure and glucose at a glance, benchmarked against WHO thresholds, with a 30-day summary for your doctor." },
      { property: "og:title", content: "Overview — ArogyaSync" },
      { property: "og:description", content: "Today's blood pressure and glucose at a glance, benchmarked against WHO thresholds." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Overview,
});

const HEADLINE: Record<Zone, string> = {
  normal: "Blood pressure is holding in the normal range.",
  borderline: "Blood pressure is sitting in the borderline range.",
  danger: "Blood pressure is above the danger line.",
};
const LEVEL: Record<Zone, number> = { normal: 0.84, borderline: 0.56, danger: 0.3 };

function Overview() {
  const { ready, entries, snapshot } = useHealth();
  const points = useMemo(
    () =>
      entries.filter(isVitals).flatMap((v) =>
        v.systolic !== undefined
          ? [{ id: v.id, t: new Date(v.at).getTime(), value: v.systolic, label: `${v.systolic}/${v.diastolic ?? "–"} mmHg, ${fmtStamp(v.at)}` }]
          : [],
      ),
    [entries],
  );

  if (!ready) return <PageSkeleton />;

  const { bp, fasting, post, heartRate } = snapshot;
  const zone = snapshot.overall;
  const normalDays = Math.round(snapshot.normalShare7d * snapshot.bpCount7d);

  const cards: { label: string; value: string; unit: string; zone?: Zone; at?: string; avg?: string }[] = [
    {
      label: "Blood pressure",
      value: bp ? `${bp.systolic}/${bp.diastolic ?? "–"}` : "–",
      unit: "mmHg",
      ...(bp ? { zone: bp.zone, at: bp.at } : {}),
      ...(snapshot.avgSystolic7d !== undefined ? { avg: `7-day avg ${snapshot.avgSystolic7d} systolic` } : {}),
    },
    {
      label: "Fasting glucose",
      value: fasting ? String(fasting.value) : "–",
      unit: "mg/dL",
      ...(fasting ? { zone: fasting.zone, at: fasting.at } : {}),
      ...(snapshot.avgFasting7d !== undefined ? { avg: `7-day avg ${snapshot.avgFasting7d}` } : {}),
    },
    {
      label: "Post-meal glucose",
      value: post ? String(post.value) : "–",
      unit: "mg/dL",
      ...(post ? { zone: post.zone, at: post.at } : {}),
      ...(snapshot.avgPost7d !== undefined ? { avg: `7-day avg ${snapshot.avgPost7d}` } : {}),
    },
    {
      label: "Heart rate",
      value: heartRate ? String(heartRate.value) : "–",
      unit: "bpm",
      ...(heartRate ? { at: heartRate.at } : {}),
      ...(snapshot.avgHeartRate7d !== undefined ? { avg: `7-day avg ${snapshot.avgHeartRate7d}` } : {}),
    },
  ];

  return (
    <div className="grid gap-10">
      <section className="surface grid gap-6 p-6 sm:p-8 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-10">
        <div className="flex items-center gap-5 md:flex-col md:gap-3">
          <LiquidHeart zone={zone} level={LEVEL[zone]} size={132} />
          <ZoneBadge zone={zone} />
        </div>
        <div className="min-w-0">
          <div className="eyebrow">
            {PATIENT.name} · {PATIENT.conditions}
          </div>
          <h1 className="mt-3 max-w-2xl font-serif text-4xl leading-[1.05] sm:text-5xl">{bp ? HEADLINE[zone] : "Log a first reading to begin."}</h1>
          {bp && (
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
              Latest reading <span className="num text-foreground">{bp.systolic}/{bp.diastolic ?? "–"} mmHg</span>, logged{" "}
              <span className="num">{fmtDay(bp.at).toLowerCase()} at {fmtTime(bp.at)}</span>.{" "}
              <span className="num text-foreground">{normalDays}</span> of the last <span className="num text-foreground">{snapshot.bpCount7d}</span> readings this week stayed under{" "}
              <span className="num">125</span>.
            </p>
          )}
          <div className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,17rem)_auto] sm:items-center">
            <ExportPdfButton />
            <Link to="/log" className={`${btnQuiet} h-11`}>
              Log a reading
              <ArrowRight {...ic} />
            </Link>
          </div>
        </div>
      </section>

      <section aria-label="Latest vitals" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {cards.map((card) => (
          <VelocityTilt key={card.label}>
            <article className="surface flex h-full flex-col p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-[13px] text-muted-foreground">{card.label}</h2>
                {card.zone && <span className={`mt-1 size-2 rounded-full bg-current ${zoneText(card.zone)}`} aria-hidden />}
              </div>
              <div className="mt-4 flex flex-wrap items-baseline gap-x-1.5">
                <span className={`num text-[28px] leading-none sm:text-4xl ${card.zone && card.zone !== "normal" ? zoneText(card.zone) : ""}`}>{card.value}</span>
                <span className="num text-[11px] text-muted-foreground">{card.unit}</span>
              </div>
              <div className="mt-3 min-h-6">{card.zone && <ZoneBadge zone={card.zone} />}</div>
              <div className="num mt-auto border-t pt-3 text-[11px] leading-relaxed text-muted-foreground">
                <div>{card.at ? fmtStamp(card.at) : "No reading yet"}</div>
                {card.avg && <div>{card.avg}</div>}
              </div>
            </article>
          </VelocityTilt>
        ))}
      </section>

      <section className="surface p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="eyebrow">Systolic pressure · last 7 days</div>
            <h2 className="mt-1.5 font-serif text-3xl leading-tight">This week against WHO bands</h2>
          </div>
          <Link to="/trends" className={btnQuiet}>
            Open trends
            <ArrowRight {...ic} />
          </Link>
        </div>
        <TrendChart points={points} thresholds={[125, 140]} zoneOf={systolicZone} days={7} floor={100} ceiling={160} height={240} />
        <div className="mt-4">
          <BandLegend
            items={[
              { zone: "normal", range: "< 125 mmHg" },
              { zone: "borderline", range: "125–140 mmHg" },
              { zone: "danger", range: "> 140 mmHg" },
            ]}
          />
        </div>
      </section>

      <section aria-labelledby="validation-title" className="grid gap-4 lg:grid-cols-2">
        <article className="surface p-6 sm:p-7">
          <div className="eyebrow">Clinical validation</div>
          <h2 id="validation-title" className="mt-2 font-serif text-3xl leading-tight">
            Certified by Dr. Prateek Jain
          </h2>
          <p className="num mt-2 text-xs text-muted-foreground">BHMS · Senior Homeopathic Consultant</p>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            Eight years of clinical experience in diabetes, high blood pressure, cancer and autoimmune support. The thresholds, wording and diet guidance in ArogyaSync were reviewed against that practice.
          </p>
        </article>
        <article className="surface p-6 sm:p-7">
          <div className="eyebrow">Benchmarks</div>
          <h2 className="mt-2 font-serif text-3xl leading-tight">Aligned with World Health Organization guidelines</h2>
          <dl className="mt-5 grid gap-px overflow-hidden rounded-lg border bg-border text-sm">
            {(
              [
                ["normal", "< 125 mmHg"],
                ["borderline", "125–140 mmHg"],
                ["danger", "> 140 mmHg"],
              ] as const
            ).map(([z, range]) => (
              <div key={z} className="flex items-center justify-between gap-3 bg-card px-4 py-3">
                <dt>
                  <ZoneBadge zone={z} />
                </dt>
                <dd className="num">{range} systolic</dd>
              </div>
            ))}
          </dl>
        </article>
      </section>

      <section aria-labelledby="roadmap-title">
        <div className="eyebrow">Roadmap</div>
        <h2 id="roadmap-title" className="mt-1.5 font-serif text-3xl leading-tight">
          In development
        </h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2">
          <li className="surface flex gap-4 p-5">
            <Languages size={20} strokeWidth={1.5} className="mt-0.5 shrink-0 text-primary" />
            <div>
              <h3 className="font-medium">Hindi and Hinglish voice</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Say a reading aloud, the way you would tell a family member, and have it logged. Built on the browser's own speech recognition.</p>
            </div>
          </li>
          <li className="surface flex gap-4 p-5">
            <Pill size={20} strokeWidth={1.5} className="mt-0.5 shrink-0 text-primary" />
            <div>
              <h3 className="font-medium">Smart pill reminders</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">A quiet daily schedule for your tablets, read from the prescriptions you have already scanned.</p>
            </div>
          </li>
        </ul>
      </section>
    </div>
  );
}
