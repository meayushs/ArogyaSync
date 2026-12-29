import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, CalendarClock, Check, Globe, Mail } from "lucide-react";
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
import { ALERT_CHANNELS, detectBrowserTimezone, type AlertChannel } from "@/lib/health/automation";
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
    setBusy(true);
    try {
      const res = await savePrefs({
        data: { timezone, digestOptIn, alertChannel, alertTarget },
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
        {!isDemo && prefsQuery.data && prefsQuery.data.timezone !== browserTz && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-accent/55 p-3.5 text-sm">
            <div className="flex items-start gap-2.5">
              <Globe size={16} strokeWidth={1.85} className="mt-0.5 shrink-0 text-primary" />
              <p className="text-xs leading-relaxed">
                Device timezone is <strong>{browserTz}</strong>, while saved schedules use{" "}
                <strong>{prefsQuery.data.timezone}</strong>. Fixed reminder times never shift
                without your confirmation.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              className={btnQuiet}
              onClick={() => void handleShiftTimezone()}
            >
              Shift schedules to {browserTz}
            </button>
          </div>
        )}

        {prefsQuery.isLoading && !isDemo ? (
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
              onChange={(e) => setTimezone(e.target.value)}
              placeholder="Asia/Kolkata"
            />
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

        <label
          htmlFor="auto-digest-opt-in"
          className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl bg-secondary/50 p-3.5 text-sm"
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
          <span>
            <span className="flex items-center gap-1.5 font-medium">
              <Mail {...ic} />
              Automated Weekly Health Digest (Sundays, <span className="num">21:30</span> IST / <span className="num">16:00</span> UTC)
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Sends only anonymized 7-day numeric totals to Groq for a 3-bullet recap (zero name,
              email, or raw notes). Opt out anytime.
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Bell size={13} strokeWidth={1.75} className="shrink-0 text-primary" />
            <span>
              Escalation ladder: <span className="num">T+0</span> reminder · <span className="num">T+15m</span> nudge · <span className="num">T+45m</span> caregiver ping
            </span>
          </span>
          <button
            type="button"
            disabled={busy || isDemo}
            className={btnPrimary}
            onClick={() => void handleSave()}
          >
            Save automation
          </button>
        </div>
        </>
        )}

        <div className="border-t pt-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <CalendarClock size={15} strokeWidth={1.85} className="text-primary" />
            Weekly digest archive
          </h3>
          {digestsQuery.isLoading && !isDemo ? (
            <div aria-busy className="mt-3 grid gap-2">
              <Bone className="h-20 rounded-2xl" />
            </div>
          ) : digestsQuery.data && digestsQuery.data.length > 0 ? (
            <ul className="mt-3 space-y-3">
              {digestsQuery.data.map((d) => (
                <li key={d.id} className="rounded-2xl border bg-card p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="num font-semibold text-foreground">
                      {d.weekStart} to {d.weekEnd}
                    </span>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
                      {d.source === "groq" ? "AI recap" : "Deterministic"} ·{" "}
                      {d.stats.adherencePercent !== null ? `${d.stats.adherencePercent}% adherence` : "No doses"}
                    </span>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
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
