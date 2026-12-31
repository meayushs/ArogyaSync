import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Eraser, LoaderCircle, Moon, Sun, Trash2, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { HoldPill } from "@/components/craft/HoldPill";
import { RefinedModal } from "@/components/craft/RefinedModal";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { supabase } from "@/integrations/supabase/client";
import { authMessage, passwordError } from "@/lib/auth-rules";
import { useHealth } from "@/lib/health/store";
import { getCareExport } from "@/lib/care.functions";
import { getCalorieExport } from "@/lib/calories.functions";
import { clearAiHistory, deleteAccount, exportMyData, getCheckups, getConsultations } from "@/lib/records.functions";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { AuthField } from "./AuthLayout";
import { AutomationPanels } from "./AutomationPanels";
import { ExportPdfButton } from "./ExportPdfButton";
import { FamilyProfilesPanel } from "./FamilyProfilesPanel";
import { ResidencyBadge } from "./ResidencyBadge";
import { WhatsAppLinkPanel } from "./WhatsAppLinkPanel";
import { Card } from "./ProfileForm";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

export function SettingsPanels() {
  const { profile, settings, saveSettings } = useHealth();
  const { theme, set: setTheme } = useTheme();

  return (
    <div className="grid gap-5">
      <FamilyProfilesPanel />

      <WhatsAppLinkPanel />

      <Card title="Appearance">
        <Row label="Theme" hint="Follows the switch in the top bar.">
          <TactileRadio
            label="Theme"
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light", label: "Light", icon: <Sun size={14} strokeWidth={1.5} /> },
              { value: "dark", label: "Dark", icon: <Moon size={14} strokeWidth={1.5} /> },
            ]}
          />
        </Row>
      </Card>

      <Card title="Clinical and AI preferences">
        <div className="grid divide-y">
          <Row label="Measurement units" hint="Used for height and weight in your profile.">
            <TactileRadio
              label="Measurement units"
              value={settings.units}
              onChange={(units) => saveSettings({ ...settings, units })}
              options={[
                { value: "metric", label: "Metric · kg / cm" },
                { value: "imperial", label: "Imperial · lbs / ft" },
              ]}
            />
          </Row>
          <Row
            label="Glucose unit"
            hint="How blood sugar is shown in your panels, history and trends. Readings are still entered in mg/dL."
          >
            <TactileRadio
              label="Glucose unit"
              value={settings.glucoseUnit}
              onChange={(glucoseUnit) => saveSettings({ ...settings, glucoseUnit })}
              options={[
                { value: "mgdl", label: "mg/dL" },
                { value: "mmol", label: "mmol/L" },
              ]}
            />
          </Row>
          <Row label="KayaSaiyam AI response style" hint="Applies from your next question.">
            <TactileRadio
              label="KayaSaiyam AI response style"
              value={settings.aiStyle}
              onChange={(aiStyle) => saveSettings({ ...settings, aiStyle })}
              options={[
                { value: "concise", label: "Concise Clinical" },
                { value: "detailed", label: "Detailed Explanations" },
              ]}
            />
          </Row>
        </div>
      </Card>

      <Card title="Account and security">
        <div className="grid gap-7 md:grid-cols-2">
          <div className="grid content-start gap-1.5">
            <label htmlFor="set-email" className="text-xs text-muted-foreground">
              Registered email
            </label>
            <input
              id="set-email"
              readOnly
              value={profile.email}
              className={cn(inputCls, "h-12 bg-secondary text-muted-foreground")}
            />
          </div>
          <PasswordForm />
        </div>
      </Card>

      <AutomationPanels />
      <DataCard />
      <DangerZone />
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-6">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {hint && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      <div className="md:justify-self-end">{children}</div>
    </div>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<{ password?: string; again?: string }>({});
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNote(null);
    const found: typeof errors = {};
    const weak = passwordError(password);
    if (weak) found.password = weak;
    if (again !== password) found.again = "The two passwords do not match.";
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return setNote({ ok: false, text: authMessage(error.message) });
      setPassword("");
      setAgain("");
      setNote({ ok: true, text: "Your password has been changed." });
    } catch (error) {
      setNote({ ok: false, text: authMessage(error instanceof Error ? error.message : "network") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
      <AuthField
        id="set-password"
        label="New password"
        type="password"
        revealPassword
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        maxLength={72}
        autoComplete="new-password"
        error={errors.password}
        hint="12+ characters, uppercase, lowercase and a number."
      />
      <AuthField
        id="set-password-again"
        label="Repeat new password"
        type="password"
        revealPassword
        value={again}
        onChange={(e) => setAgain(e.target.value)}
        maxLength={72}
        autoComplete="new-password"
        error={errors.again}
      />
      <p
        role="status"
        className={cn(note?.text ? "text-sm" : "sr-only", note?.ok ? "text-zone-normal" : "text-zone-danger")}
      >
        {note?.text}
      </p>
      <button type="submit" disabled={busy} className={cn(btnPrimary, "justify-self-start")}>
        {busy && <LoaderCircle aria-hidden {...ic} className="animate-spin motion-reduce:animate-none" />}
        {busy ? "One moment" : "Change password"}
      </button>
    </form>
  );
}

function DataCard() {
  const { isDemo } = useHealth();
  const exportAll = useServerFn(exportMyData);
  const exportRecords = useServerFn(getCheckups);
  const exportTalks = useServerFn(getConsultations);
  const exportCare = useServerFn(getCareExport);
  const exportCalories = useServerFn(getCalorieExport);
  const clear = useServerFn(clearAiHistory);
  const [exporting, setExporting] = useState(false);

  const download = async () => {
    if (isDemo) {
      toast("Demo Mode is isolated", { description: "Sign in to export your own data file." });
      return;
    }
    setExporting(true);
    try {
      const res = await exportAll();
      if (!res.ok) throw new Error(res.reason);
      const chunks: BlobPart[] = [res.json.slice(0, -1).replace(/,"checkups":\[\],"aiConsultations":\[\]$/, ""), ',"checkups":['];
      let cursor: import("@/lib/production").RecordCursor | null = null;
      let count = 0;
      do {
        const page = await exportRecords({ data: cursor ? { cursor } : {} });
        if (!page.ok) throw new Error(page.reason);
        for (const record of page.checkups) chunks.push((count++ ? "," : "") + JSON.stringify(record));
        cursor = page.nextCursor;
      } while (cursor);
      chunks.push('],"aiConsultations":[');
      count = 0;
      do {
        const page = await exportTalks({ data: cursor ? { cursor } : {} });
        if (!page.ok) throw new Error(page.reason);
        for (const talk of page.conversations) chunks.push((count++ ? "," : "") + JSON.stringify({ prompt: talk.prompt, response: (() => { try { return JSON.parse(talk.response) as unknown; } catch { return talk.response; } })(), createdAt: talk.at }));
        cursor = page.nextCursor;
      } while (cursor);
      chunks.push("]");
      for (const collection of ["medications", "medication_logs"] as const) {
        chunks.push(`,"${collection}":[`); let careCursor: string | null = null; let careCount = 0;
        do { const page = await exportCare({data:{collection,...(careCursor?{cursor:careCursor}:{})}}); if(!page.ok)throw new Error(page.reason); for(const item of page.items)chunks.push((careCount++?",":"")+JSON.stringify(item)); careCursor=page.nextCursor; } while(careCursor);
        chunks.push("]");
      }
      chunks.push(',"calorie_logs":[');
      let calCursor: import("@/lib/production").RecordCursor | null = null;
      let calCount = 0;
      do {
        const page = await exportCalories({ data: calCursor ? { cursor: calCursor } : {} });
        if (!page.ok) throw new Error(page.reason);
        for (const item of page.logs) chunks.push((calCount++ ? "," : "") + JSON.stringify(item));
        calCursor = page.nextCursor;
      } while (calCursor);
      chunks.push("]}");
      const { downloadBlob } = await import("@/lib/health/pdf");
      downloadBlob(
        new Blob(chunks, { type: "application/json" }),
        `ArogyaSync-my-data-${new Date().toISOString().slice(0, 10)}.json`,
      );
      toast("Your data file was downloaded");
    } catch (error) {
      console.error("Exporting data failed:", error instanceof Error ? error.message : error);
      toast.error("Your data could not be exported. Try again.");
    } finally {
      setExporting(false);
    }
  };

  const clearHistory = async () => {
    if (isDemo) {
      toast("Demo Mode has no saved AI history.");
      return;
    }
    try {
      const res = await clear();
      if (!res.ok) throw new Error(res.reason);
      toast("AI consultation history cleared", {
        description:
          res.deleted === 0
            ? "There was nothing saved."
            : `${res.deleted} saved ${res.deleted === 1 ? "exchange was" : "exchanges were"} deleted.`,
      });
    } catch (error) {
      console.error("Clearing AI history failed:", error instanceof Error ? error.message : error);
      toast.error("The AI history could not be cleared. Try again.");
    }
  };

  return (
    <Card title="Data and privacy">
      <div className="grid divide-y">
        <div className="pb-4">
          <ResidencyBadge />
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Core health profiles, logs, reminders, and report files are stored in Supabase Mumbai
            (ap-south-1). AI features send only the current request payload to Groq&apos;s external
            inference API — never your password or unrelated records. Server secrets never reach
            the browser.
          </p>
        </div>
        <Row
          label="Export all my data"
          hint="One JSON file with your profile, every record and your KayaSaiyam AI history. The doctor summary is the 30-day PDF."
        >
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exporting}
              onClick={() => void download()}
              className={cn(btnQuiet, "h-11")}
            >
              <Download {...ic} />
              {exporting ? "Preparing" : "Download JSON"}
            </button>
            <ExportPdfButton />
          </div>
        </Row>
        <Row
          label="Clear AI consultation history"
          hint="Deletes every saved question and answer. Your health records stay."
        >
          <HoldPill
            label="Hold to clear history"
            icon={<Eraser {...ic} />}
            onConfirm={() => void clearHistory()}
          />
        </Row>
      </div>
    </Card>
  );
}

function DangerZone() {
  const { isDemo } = useHealth();
  const erase = useServerFn(deleteAccount);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const res = await erase();
      if (!res.ok) {
        setProblem(
          res.reason === "auth"
            ? "Your records were deleted, but the sign-in could not be removed. Hold the button again to finish."
            : "Your account could not be deleted. Nothing was removed. Try again in a moment.",
        );
        return;
      }
      await queryClient.cancelQueries();
      queryClient.clear();
      // The account no longer exists, so only this device's session needs ending.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      try {
        window.localStorage.clear();
      } catch {
        // Storage can be unavailable in private windows.
      }
      toast("Your account was deleted");
      void navigate({ to: "/auth", replace: true });
    } catch (error) {
      console.error("Deleting the account failed:", error instanceof Error ? error.message : error);
      setProblem("Your account could not be deleted. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-zone-danger/40 bg-zone-danger-tint p-5 max-md:border-0 max-md:shadow-mobile sm:p-7">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-6">
        <div className="min-w-0">
          <div className="eyebrow text-zone-danger">Danger zone</div>
          <h2 className="heading mt-1.5 text-xl leading-tight">Delete account</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Permanently removes your sign-in, profile, every record and your AI history. This cannot
            be undone.
          </p>
        </div>
        <button
          type="button"
          disabled={isDemo}
          onClick={() => {
            setTyped("");
            setProblem(null);
            setOpen(true);
          }}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-zone-danger bg-card px-5 text-sm font-medium text-zone-danger outline-hidden transition-colors hover:bg-zone-danger hover:text-destructive-foreground focus-visible:ring-2 focus-visible:ring-zone-danger disabled:opacity-45"
        >
          <Trash2 {...ic} />
          Delete account
        </button>
      </div>

      <RefinedModal
        open={open}
        onOpenChange={(next) => !busy && setOpen(next)}
        icon={<TriangleAlert size={18} strokeWidth={1.5} className="text-zone-danger" />}
        title="Delete your account for good"
        description="Your sign-in, profile, records and AI history are removed permanently. You can sign up again later with the same email."
        action="Keep my account"
        onAction={() => !busy && setOpen(false)}
      >
        <div className="grid gap-4 px-6 py-5">
          <div className="grid gap-1.5">
            <label htmlFor="delete-confirm" className="text-xs text-muted-foreground">
              Type <span className="font-semibold tracking-wide text-foreground">DELETE</span> to continue
            </label>
            <input
              id="delete-confirm"
              className={inputCls}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <HoldPill
            className="w-full"
            label={busy ? "Deleting" : "Hold for 1.5 seconds to delete"}
            icon={<Trash2 {...ic} />}
            disabled={busy || typed.trim() !== "DELETE"}
            onConfirm={() => void confirm()}
          />
          <p role="alert" className="min-h-5 text-sm text-zone-danger">
            {problem}
          </p>
        </div>
      </RefinedModal>
    </section>
  );
}
