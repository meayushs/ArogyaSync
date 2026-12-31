import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, CalendarClock, Check, Globe, LoaderCircle, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bone } from "@/components/craft/Handoff";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  applyTimezoneShift,
  getAutomationPrefs,
  getWeeklyDigests,
  updateAutomationPrefs,
} from "@/lib/automation.functions";
import { ALERT_CHANNELS, canonicalTimezone, detectBrowserTimezone, isSameTimezone, type AlertChannel } from "@/lib/health/automation";
import { useHealth } from "@/lib/health/store";
import { Card } from "./ProfileForm";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

const CHANNEL_LABEL: Record<AlertChannel, string> = {
  in_app: "In-app only",
  telegram: "Telegram bot (chat ID)",
  whatsapp: "WhatsApp (E.164 phone)",
  email: "Email (Resend)",
  webhook: "HTTPS webhook URL",
};

/** Settings panel for Auto-Escalation Dose Ladder alerts, Timezone Shift, and Weekly Health Digest. */
export function AutomationPanels() {
  const { userId, isDemo } = useHealth();
  const queryClient = useQueryClient();
  const fetchPrefs = useServerFn(getAutomationPrefs);
  const savePrefs = useServerFn(updateAutomationPrefs);
  const shiftTz = useServerFn(applyTimezoneShift);
  const fetchDigests = useServerFn(getWeeklyDigests);

  const prefsQuery = useQuery({
    queryKey: ["automation-prefs", userId],
    queryFn: async () => {
      const r = await fetchPrefs();
      if (!r.ok) throw new Error(r.reason);
      return r.prefs;
    },
    enabled: !isDemo,
    staleTime: 60_000,
  });

  const digestsQuery = useQuery({
    queryKey: ["weekly-digests", userId],
    queryFn: async () => {
      const r = await fetchDigests();
      if (!r.ok) throw new Error(r.reason);
      return r.digests;
    },
    enabled: !isDemo,
    staleTime: 60_000,
  });

  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [digestOptIn, setDigestOptIn] = useState(false);
  const [alertChannel, setAlertChannel] = useState<AlertChannel>("in_app");
  const [alertTarget, setAlertTarget] = useState("");
  const [tzError, setTzError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const browserTz = typeof window !== "undefined" ? detectBrowserTimezone() : "Asia/Kolkata";

  useEffect(() => {
    const p = prefsQuery.data;
    if (!p) return;
    setTimezone(p.timezone);
    setDigestOptIn(p.digestOptIn);
    setAlertChannel(p.alertChannel);
    setAlertTarget(p.alertTarget);
  }, [prefsQuery.data]);

  const handleSave = async () => {
    if (isDemo) {
      toast("Demo Mode does not send automated alerts or digests.");
      return;
    }
    let normalizedTz: string;
    try {
      Intl.DateTimeFormat("en-US", { timeZone: timezone.trim() });
      normalizedTz = canonicalTimezone(timezone.trim());
      setTimezone(normalizedTz);
      setTzError(null);
    } catch {
      setTzError("Enter a valid IANA timezone (for example Asia/Kolkata or Europe/London).");
      return;
    }
    setBusy(true);
    try {
      const res = await savePrefs({
        data: { timezone: normalizedTz, digestOptIn, alertChannel, alertTarget },
      });
      if (!res.ok) throw new Error(res.reason);
      queryClient.setQueryData(["automation-prefs", userId], res.prefs);
      toast.success("Automation preferences saved");
    } catch {
      toast.error("Could not save automation settings.");
    } finally {
      setBusy(false);
    }
  };

  const handleShiftTimezone = async () => {
    if (isDemo) return;
    setBusy(true);
    try {
      const res = await shiftTz({ data: { fromTz: timezone, toTz: browserTz } });
      if (!res.ok) throw new Error(res.reason);
      setTimezone(res.timezone);
      void queryClient.invalidateQueries({ queryKey: ["automation-prefs", userId] });
      void queryClient.invalidateQueries({ queryKey: ["daily-care", userId] });
      toast.success(`Shifted ${res.shiftedCount} fixed reminder(s) to ${res.timezone}`);
    } catch {
      toast.error("Could not shift reminder times.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Automation & weekly digest">
      <div className="space-y-5">
        {!isDemo && prefsQuery.data && !isSameTimezone(prefsQuery.data.timezone, browserTz) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-secondary/75 px-4 py-3 text-sm">
            <div className="flex items-start gap-2.5">
              <Globe size={16} strokeWidth={1.85} className="mt-0.5 shrink-0 text-primary" />
              <p className="text-xs leading-relaxed text-foreground">
                Device timezone is <strong className="num">{browserTz}</strong>, saved schedules use{" "}
                <strong className="num">{prefsQuery.data.timezone}</strong>.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              className={`${btnQuiet} h-9 max-w-full px-3.5 text-xs max-md:h-auto max-md:min-h-11 max-md:whitespace-normal max-md:py-2 max-md:text-center`}
              onClick={() => void handleShiftTimezone()}
            >
              Shift schedules to {browserTz}
            </button>
          </div>
        )}

        {prefsQuery.isError && !isDemo ? (
          <div role="alert" className="grid gap-2 rounded-xl border border-zone-danger/30 bg-zone-danger-tint p-4 text-sm">
            <p>Could not load automation preferences.</p>
            <button type="button" className={`${btnQuiet} justify-self-start`} onClick={() => void prefsQuery.refetch()}>
              Try again
            </button>
          </div>
        ) : prefsQuery.isLoading && !isDemo ? (
          <div aria-busy className="grid gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Bone className="h-11 rounded-2xl" />
              <Bone className="h-11 rounded-2xl" />
            </div>
            <Bone className="h-16 rounded-2xl" />
          </div>
        ) : (
        <>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="grid gap-1.5 text-xs text-muted-foreground">
            Saved IANA timezone
            <input
              className={inputCls}
              value={timezone}
              disabled={isDemo}
              aria-invalid={tzError ? true : undefined}
              aria-describedby={tzError ? "auto-tz-error" : undefined}
              onChange={(e) => {
                setTimezone(e.target.value);
                if (tzError) setTzError(null);
              }}
              placeholder="Asia/Kolkata"
            />
            {tzError && (
              <span id="auto-tz-error" role="alert" className="text-xs text-zone-danger">
                {tzError}
              </span>
            )}
          </label>
          <div className="grid gap-1.5 text-xs text-muted-foreground">
            <span id="auto-channel-label">Escalation &amp; digest delivery channel</span>
            <Select
              value={alertChannel}
              disabled={isDemo}
              onValueChange={(v) => setAlertChannel(v as AlertChannel)}
            >
              <SelectTrigger aria-labelledby="auto-channel-label" className="h-11 rounded-2xl bg-card text-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ALERT_CHANNELS.map((ch) => (
                  <SelectItem key={ch} value={ch}>
                    {CHANNEL_LABEL[ch]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {alertChannel !== "in_app" && (
          <label className="grid gap-1.5 text-xs text-muted-foreground">
            Destination ({CHANNEL_LABEL[alertChannel]})
            <input
              className={inputCls}
              value={alertTarget}
              disabled={isDemo}
              maxLength={200}
              onChange={(e) => setAlertTarget(e.target.value)}
              placeholder={
                alertChannel === "email"
                  ? "you@example.com"
                  : alertChannel === "webhook"
                    ? "https://hooks.example.com/..."
                    : alertChannel === "whatsapp"
                      ? "+919876543210"
                      : "123456789"
              }
            />
          </label>
        )}

        <div className="space-y-2">
          <p className="font-brand text-xs font-medium text-muted-foreground">Escalation Ladder</p>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-secondary/80 px-3 py-2 font-brand font-medium text-foreground">
              <span className="num font-semibold text-primary">T+0</span>
              Reminder
            </span>
            <ArrowRight size={14} strokeWidth={1.75} className="shrink-0 text-muted-foreground" aria-hidden />
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-secondary/80 px-3 py-2 font-brand font-medium text-foreground">
              <span className="num font-semibold text-primary">T+15m</span>
              Nudge
            </span>
            <ArrowRight size={14} strokeWidth={1.75} className="shrink-0 text-muted-foreground" aria-hidden />
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-secondary/80 px-3 py-2 font-brand font-medium text-foreground">
              <span className="num font-semibold text-primary">T+45m</span>
              Caregiver ping
            </span>
          </div>
        </div>

        <label
          htmlFor="auto-digest-opt-in"
          className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm"
        >
          <CheckboxPrimitive.Root
            id="auto-digest-opt-in"
            checked={digestOptIn}
            disabled={isDemo}
            onCheckedChange={(v) => setDigestOptIn(v === true)}
            className="mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] border-primary/40 bg-card outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-45"
          >
            <CheckboxPrimitive.Indicator className="grid place-items-center text-current">
              <Check size={12} strokeWidth={2.75} />
            </CheckboxPrimitive.Indicator>
          </CheckboxPrimitive.Root>
          <span className="min-w-0">
            <span className="flex min-w-0 items-start gap-1.5 font-medium">
              <Mail aria-hidden size={15} strokeWidth={1.5} className="mt-0.5 shrink-0" />
              <span className="min-w-0">
                Automated Weekly Health Digest (Sundays, <span className="num">21:30</span> IST / <span className="num">16:00</span> UTC)
              </span>
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Anonymized 7-day numeric totals only (zero name, email, or raw notes). Opt out anytime.
            </span>
          </span>
        </label>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={busy || isDemo}
            className={`${btnPrimary} px-6`}
            onClick={() => void handleSave()}
          >
            {busy && <LoaderCircle aria-hidden {...ic} className="animate-spin motion-reduce:animate-none" />}
            {busy ? "Saving" : "Save automation"}
          </button>
        </div>
        </>
        )}

        <div className="border-t border-border/70 pt-5">
          <h3 className="flex items-center gap-1.5 font-brand text-sm font-semibold">
            <CalendarClock size={16} strokeWidth={1.85} className="text-primary" />
            Weekly digest archive
          </h3>
          {digestsQuery.isError && !isDemo ? (
            <div role="alert" className="mt-3 grid gap-2 rounded-xl border border-zone-danger/30 bg-zone-danger-tint p-3.5 text-sm">
              <p>Could not load archived weekly digests.</p>
              <button type="button" className={`${btnQuiet} justify-self-start`} onClick={() => void digestsQuery.refetch()}>
                Try again
              </button>
            </div>
          ) : digestsQuery.isLoading && !isDemo ? (
            <div aria-busy className="mt-3 grid gap-3">
              <Bone className="h-24 rounded-2xl" />
            </div>
          ) : digestsQuery.data && digestsQuery.data.length > 0 ? (
            <ul className="mt-3 space-y-3">
              {digestsQuery.data.map((d) => (
                <li key={d.id} className="rounded-2xl border-0 bg-secondary/60 p-4 sm:p-5 md:border md:border-border/80 md:bg-card">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="num text-sm font-semibold text-foreground">
                      {d.weekStart} – {d.weekEnd}
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 font-brand text-[11px] font-medium ${d.stats.adherencePercent !== null ? "bg-zone-normal-tint text-zone-normal" : "bg-secondary text-muted-foreground"}`}>
                      {d.source === "groq" ? "AI recap" : "Deterministic"} ·{" "}
                      {d.stats.adherencePercent !== null ? (
                        <>
                          <span className="num">{d.stats.adherencePercent}%</span> adherence
                        </>
                      ) : (
                        "No doses"
                      )}
                    </span>
                  </div>
                  <ul className="mt-2.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground marker:text-muted-foreground/60">
                    {d.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              {isDemo
                ? "Weekly digests are generated for signed-in accounts opted in above."
                : "No weekly digests archived yet. Opt in above to receive your first Sunday recap."}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
