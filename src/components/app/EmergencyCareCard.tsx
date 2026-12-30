import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Bell,
  Check,
  Copy,
  ExternalLink,
  LoaderCircle,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlink,
  UserPlus,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DesktopTilt } from "@/components/craft/DesktopTilt";
import { Bone } from "@/components/craft/Handoff";
import { RefinedModal } from "@/components/craft/RefinedModal";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { supabase } from "@/integrations/supabase/client";
import {
  acknowledgeCaregiverAlert,
  createCaregiverInvite,
  getCaregiverState,
  acceptCaregiverInvite,
  revokeCaregiverLink,
} from "@/lib/caregiver.functions";
import {
  getEmergencyCard,
  revokeEmergencyToken,
  rotateEmergencyToken,
  updateEmergencyCard,
} from "@/lib/emergency.functions";
import {
  DEFAULT_EMERGENCY_CONSENT,
  emergencyCardUrl,
  type EmergencyConsent,
} from "@/lib/health/emergency";
import { useHealth } from "@/lib/health/store";
import { QrCodeSvg } from "./QrCodeSvg";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

/** Compact QR trigger button placed right on the Overview Health Card. */
export function EmergencyQrTrigger({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-11 min-w-0 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border/80 bg-card/90 px-3.5 text-sm font-medium text-foreground outline-hidden transition-colors hover:border-primary/45 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <QrCode {...ic} />
      <span>Emergency QR</span>
    </button>
  );
}

/**
 * Full Emergency QR Health Card & Caregiver Live Sync manager modal.
 * Supports: consented field toggles, SOS contact, regenerate/revoke QR token,
 * one-time caregiver pairing, and live missed-dose alerts over Supabase Realtime.
 */
export function EmergencyCareModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
}) {
  const { userId, profile, isDemo } = useHealth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"qr" | "caregiver">("qr");

  const fetchCard = useServerFn(getEmergencyCard);
  const saveCard = useServerFn(updateEmergencyCard);
  const rotate = useServerFn(rotateEmergencyToken);
  const revoke = useServerFn(revokeEmergencyToken);

  const fetchCg = useServerFn(getCaregiverState);
  const inviteCg = useServerFn(createCaregiverInvite);
  const acceptCg = useServerFn(acceptCaregiverInvite);
  const unlinkCg = useServerFn(revokeCaregiverLink);
  const ackAlert = useServerFn(acknowledgeCaregiverAlert);

  const cardQuery = useQuery({
    queryKey: ["emergency-card", userId],
    queryFn: async () => {
      if (isDemo) return null;
      const res = await fetchCard();
      if (!res.ok) throw new Error(res.reason);
      return res.card;
    },
    enabled: open && !isDemo,
    staleTime: 30_000,
  });

  const cgQuery = useQuery({
    queryKey: ["caregiver-state", userId],
    queryFn: async () => {
      if (isDemo) return { links: [], alerts: [] };
      const res = await fetchCg();
      if (!res.ok) throw new Error(res.reason);
      return { links: res.links, alerts: res.alerts };
    },
    enabled: open && !isDemo,
    staleTime: 15_000,
  });

  // Subscribe to Supabase Realtime for live missed/skipped-dose alerts and pairing changes.
  useEffect(() => {
    if (!open || isDemo || !userId) return;
    const channel = supabase
      .channel(`caregiver-live-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "caregiver_alerts" },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["caregiver-state", userId] });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "caregiver_links" },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["caregiver-state", userId] });
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void queryClient.invalidateQueries({ queryKey: ["caregiver-state", userId] });
        }
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [open, isDemo, userId, queryClient]);

  const card = cardQuery.data;
  const [consent, setConsent] = useState<EmergencyConsent>(DEFAULT_EMERGENCY_CONSENT);
  const [sosName, setSosName] = useState("");
  const [sosRelation, setSosRelation] = useState("");
  const [sosPhone, setSosPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [pairCodeInput, setPairCodeInput] = useState("");
  const [caregiverLabelInput, setCaregiverLabelInput] = useState("");

  useEffect(() => {
    if (!card) return;
    setConsent(card.consent);
    setSosName(card.sosName);
    setSosRelation(card.sosRelation);
    setSosPhone(card.sosPhone);
  }, [card]);

  const origin = typeof window !== "undefined" ? window.location.origin : "https://arogyasync.app";
  const shareUrl = card && !card.revoked ? emergencyCardUrl(origin, card.token) : "";

  const handleSaveCard = async () => {
    if (isDemo) {
      toast("Demo Mode is read-only", { description: "Sign in to create your own live Emergency QR card." });
      return;
    }
    setBusy(true);
    try {
      const res = await saveCard({ data: { consent, sosName, sosRelation, sosPhone } });
      if (!res.ok) throw new Error(res.reason);
      queryClient.setQueryData(["emergency-card", userId], res.card);
      toast.success("Emergency card settings saved");
    } catch {
      toast.error("Could not save emergency card. Check phone format and try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleRotate = async () => {
    if (isDemo) return;
    setBusy(true);
    try {
      const res = await rotate();
      if (!res.ok) throw new Error(res.reason);
      queryClient.setQueryData(["emergency-card", userId], res.card);
      toast.success("New QR link generated", { description: "Your previous QR link is now invalid." });
    } catch {
      toast.error("Could not regenerate QR link.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (isDemo) return;
    setBusy(true);
    try {
      const res = await revoke();
      if (!res.ok) throw new Error(res.reason);
      queryClient.setQueryData(["emergency-card", userId], res.card);
      toast("Emergency QR link revoked");
    } catch {
      toast.error("Could not revoke QR link.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvite = async () => {
    if (isDemo) return;
    setBusy(true);
    try {
      const res = await inviteCg({ data: { patientLabel: profile.name || "Family member" } });
      if (!res.ok) throw new Error(res.reason);
      void queryClient.invalidateQueries({ queryKey: ["caregiver-state", userId] });
      toast.success("Caregiver invite code created");
    } catch {
      toast.error("Could not create invite code.");
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo || !pairCodeInput.trim()) return;
    setBusy(true);
    try {
      const res = await acceptCg({
        data: {
          pairCode: pairCodeInput.trim().toUpperCase(),
          caregiverLabel: caregiverLabelInput.trim() || profile.name || "Caregiver",
        },
      });
      if (!res.ok) {
        toast.error(
          res.reason === "already_saved"
            ? "You cannot pair with your own invite code."
            : "Invite code is invalid or expired.",
        );
        return;
      }
      setPairCodeInput("");
      setCaregiverLabelInput("");
      void queryClient.invalidateQueries({ queryKey: ["caregiver-state", userId] });
      toast.success("Caregiver paired live");
    } catch {
      toast.error("Could not claim that invite code.");
    } finally {
      setBusy(false);
    }
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text).then(
      () => toast.success(`${label} copied`),
      () => toast.error("Could not copy automatically."),
    );
  };

  const unreadAlerts = cgQuery.data?.alerts.filter((a) => !a.acknowledged).length ?? 0;

  return (
    <RefinedModal
      open={open}
      onOpenChange={onOpenChange}
      icon={<QrCode aria-hidden size={18} strokeWidth={1.75} className="text-primary" />}
      title="Emergency QR & Caregiver Sync"
      description="Share only what you consent to in an emergency, and link a family caregiver for live missed-dose alerts."
      action="Close"
      onAction={() => onOpenChange(false)}
      wide
    >
      <div className="space-y-5 p-5 sm:p-6">
        <SquashToggle
          tone="theme"
          role="tablist"
          size="sm"
          label="Emergency QR and caregiver sections"
          value={tab}
          onChange={setTab}
          className="max-sm:grid max-sm:w-full max-sm:grid-cols-2"
          itemClassName="px-4 max-sm:px-2.5"
          options={[
            { value: "qr", label: "Emergency QR Card", shortLabel: "QR Card", icon: <QrCode aria-hidden size={14} strokeWidth={1.75} /> },
            {
              value: "caregiver",
              label: (
                <>
                  <span>Caregiver Live Sync</span>
                  {unreadAlerts > 0 && (
                    <span className="num ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-zone-danger-solid px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                      {unreadAlerts}
                    </span>
                  )}
                </>
              ),
              shortLabel: (
                <>
                  <span>Caregiver</span>
                  {unreadAlerts > 0 && (
                    <span className="num ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-zone-danger-solid px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                      {unreadAlerts}
                    </span>
                  )}
                </>
              ),
              icon: <Bell aria-hidden size={14} strokeWidth={1.75} />,
            },
          ]}
        />

        {isDemo && (
          <div className="flex items-start gap-2.5 rounded-xl border border-zone-borderline/35 bg-zone-borderline-tint p-3.5 text-sm">
            <ShieldAlert size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-zone-borderline" />
            <p>
              <strong>Demo Mode:</strong> Live public emergency tokens and caregiver pairing are
              disabled in the isolated sandbox so no real user data or public links are created.
            </p>
          </div>
        )}

        {tab === "qr" ? (
          cardQuery.isError && !isDemo ? (
            <div role="alert" className="grid gap-3 rounded-xl border border-zone-danger/30 bg-zone-danger-tint p-4 text-sm">
              <p>Could not load your Emergency QR card right now.</p>
              <button type="button" className={`${btnQuiet} justify-self-start`} onClick={() => void cardQuery.refetch()}>
                Try again
              </button>
            </div>
          ) : cardQuery.isLoading && !isDemo ? (
            <div aria-busy className="grid gap-5 md:grid-cols-[auto_minmax(0,1fr)]">
              <Bone className="mx-auto size-[168px] rounded-2xl" />
              <div className="grid gap-3">
                <Bone className="h-5 w-44" />
                <Bone className="h-11 rounded-xl" />
                <Bone className="h-11 rounded-xl" />
                <Bone className="h-11 rounded-xl" />
                <Bone className="h-11 rounded-xl" />
              </div>
            </div>
          ) : (
          <div className="grid gap-5 md:grid-cols-[auto_minmax(0,1fr)]">
            <div className="grid justify-items-center gap-3">
              {shareUrl ? (
                <>
                  <DesktopTilt>
                    <QrCodeSvg value={shareUrl} size={156} label="Emergency Health Card QR code" />
                  </DesktopTilt>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      className={btnQuiet}
                      onClick={() => copyText(shareUrl, "Emergency link")}
                    >
                      <Copy {...ic} />
                      Copy link
                    </button>
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={btnQuiet}
                    >
                      <ExternalLink {...ic} />
                      Preview
                    </a>
                  </div>
                </>
              ) : (
                <div className="grid size-[168px] place-items-center rounded-2xl border border-dashed border-border bg-secondary/40 p-4 text-center text-xs text-muted-foreground">
                  {card?.revoked
                    ? "QR link revoked. Regenerate to activate a fresh code."
                    : "Save settings or generate a code to activate your Emergency QR card."}
                </div>
              )}
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  disabled={busy || isDemo}
                  className={btnQuiet}
                  onClick={() => void handleRotate()}
                >
                  <RefreshCw {...ic} />
                  {card ? "Regenerate" : "Generate QR"}
                </button>
                {card && !card.revoked && (
                  <button
                    type="button"
                    disabled={busy || isDemo}
                    className={`${btnQuiet} text-zone-danger`}
                    onClick={() => void handleRevoke()}
                  >
                    Revoke
                  </button>
                )}
              </div>
            </div>

            <div className="min-w-0 space-y-4">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Fields shown when scanned</legend>
                {(
                  [
                    ["bloodGroup", "Blood group"],
                    ["allergies", "Allergies"],
                    ["medications", "Active medications (patient-entered)"],
                    ["sosContact", "SOS contact details"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    htmlFor={`em-consent-${key}`}
                    className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl bg-card/85 px-3 py-2 text-sm transition-colors hover:bg-card"
                  >
                    <CheckboxPrimitive.Root
                      id={`em-consent-${key}`}
                      checked={consent[key]}
                      disabled={isDemo}
                      onCheckedChange={(v) => setConsent((prev) => ({ ...prev, [key]: v === true }))}
                      className="grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] border-primary/40 bg-card outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <CheckboxPrimitive.Indicator className="grid place-items-center text-current">
                        <Check size={12} strokeWidth={2.75} />
                      </CheckboxPrimitive.Indicator>
                    </CheckboxPrimitive.Root>
                    <span>{label}</span>
                  </label>
                ))}
              </fieldset>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs text-muted-foreground">
                  SOS contact name
                  <input
                    className={inputCls}
                    maxLength={80}
                    disabled={isDemo}
                    value={sosName}
                    onChange={(e) => setSosName(e.target.value)}
                    placeholder="e.g. Priya Sharma"
                  />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Relationship
                  <input
                    className={inputCls}
                    maxLength={40}
                    disabled={isDemo}
                    value={sosRelation}
                    onChange={(e) => setSosRelation(e.target.value)}
                    placeholder="e.g. Spouse / Son"
                  />
                </label>
              </div>
              <label className="grid gap-1 text-xs text-muted-foreground">
                SOS phone number
                <input
                  type="tel"
                  className={inputCls}
                  maxLength={24}
                  disabled={isDemo}
                  value={sosPhone}
                  onChange={(e) => setSosPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck size={14} strokeWidth={1.75} className="text-zone-normal" />
                  Stored in Mumbai (ap-south-1) · email &amp; labs stay private
                </span>
                <button
                  type="button"
                  disabled={busy || isDemo}
                  className={btnPrimary}
                  onClick={() => {
                    setBusyAction("save");
                    void handleSaveCard().finally(() => setBusyAction(null));
                  }}
                >
                  {busyAction === "save" && <LoaderCircle aria-hidden {...ic} className="animate-spin motion-reduce:animate-none" />}
                  {busyAction === "save" ? "Saving" : "Save card"}
                </button>
              </div>
            </div>
          </div>
          )
        ) : (
          <div className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl bg-card p-4 shadow-mobile md:border md:shadow-none">
                <h3 className="text-sm font-semibold">Share an invite code</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Create a one-time code for a trusted caregiver. When you skip a dose, their
                  ArogyaSync screen updates live via Supabase Realtime.
                </p>
                <button
                  type="button"
                  disabled={busy || isDemo}
                  className={`${btnPrimary} mt-3`}
                  onClick={() => {
                    setBusyAction("invite");
                    void handleCreateInvite().finally(() => setBusyAction(null));
                  }}
                >
                  {busyAction === "invite" ? <LoaderCircle aria-hidden {...ic} className="animate-spin motion-reduce:animate-none" /> : <UserPlus aria-hidden {...ic} />}
                  {busyAction === "invite" ? "Generating" : "Generate 6-char code"}
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  setBusyAction("pair");
                  void handleAcceptInvite(e).finally(() => setBusyAction(null));
                }}
                className="rounded-2xl bg-card p-4 shadow-mobile md:border md:shadow-none"
              >
                <h3 className="text-sm font-semibold">Pair as a caregiver</h3>
                <div className="mt-2 grid gap-2">
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Invite code
                    <input
                      className={`${inputCls} num uppercase`}
                      placeholder="Enter 6-char code"
                      value={pairCodeInput}
                      maxLength={10}
                      disabled={isDemo}
                      onChange={(e) => setPairCodeInput(e.target.value.toUpperCase())}
                    />
                  </label>
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Your label (optional)
                    <input
                      className={inputCls}
                      placeholder="e.g. Daughter"
                      value={caregiverLabelInput}
                      maxLength={60}
                      disabled={isDemo}
                      onChange={(e) => setCaregiverLabelInput(e.target.value)}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy || isDemo || pairCodeInput.trim().length < 6}
                    className={btnQuiet}
                  >
                    {busyAction === "pair" && <LoaderCircle aria-hidden {...ic} className="animate-spin motion-reduce:animate-none" />}
                    {busyAction === "pair" ? "Pairing" : "Pair live"}
                  </button>
                </div>
              </form>
            </div>

            {cgQuery.data && cgQuery.data.links.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Linked connections</h3>
                <ul className="divide-y rounded-2xl bg-card md:border">
                  {cgQuery.data.links.map((link) => (
                    <li
                      key={link.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="break-words font-medium [overflow-wrap:anywhere]">
                          {link.role === "patient"
                            ? link.caregiverLabel || "Pending caregiver"
                            : link.patientLabel || "Family member"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {link.status === "pending" && link.pairCode ? (
                            <>
                              Invite code:{" "}
                              <strong className="num tracking-wider text-foreground">
                                {link.pairCode}
                              </strong>{" "}
                              (expires in 24h)
                            </>
                          ) : (
                            `${link.role === "patient" ? "Caregiver" : "Monitoring"} · ${link.status}`
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {link.pairCode && (
                          <button
                            type="button"
                            className={btnQuiet}
                            onClick={() => copyText(link.pairCode ?? "", "Invite code")}
                          >
                            <Copy {...ic} />
                            Copy
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          className={`${btnQuiet} text-zone-danger`}
                          onClick={() => {
                            setBusy(true);
                            void unlinkCg({ data: { linkId: link.id } })
                              .then((res) => {
                                if (!res.ok) throw new Error(res.reason);
                                void queryClient.invalidateQueries({ queryKey: ["caregiver-state", userId] });
                                toast("Caregiver link removed");
                              })
                              .catch(() => toast.error("Could not remove caregiver link."))
                              .finally(() => setBusy(false));
                          }}
                        >
                          <Unlink {...ic} />
                          Unlink
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Live missed &amp; skipped dose alerts</h3>
              {cgQuery.isError && !isDemo ? (
                <div role="alert" className="grid gap-2 rounded-xl border border-zone-danger/30 bg-zone-danger-tint p-3.5 text-sm">
                  <p>Could not load caregiver connections and alerts.</p>
                  <button type="button" className={`${btnQuiet} justify-self-start`} onClick={() => void cgQuery.refetch()}>
                    Try again
                  </button>
                </div>
              ) : cgQuery.isLoading && !isDemo ? (
                <div aria-busy className="grid gap-2">
                  <Bone className="h-14 rounded-2xl" />
                </div>
              ) : cgQuery.data && cgQuery.data.alerts.length > 0 ? (
                <ul className="divide-y rounded-2xl bg-card md:border">
                  {cgQuery.data.alerts.map((alert) => (
                    <li
                      key={alert.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="break-words font-medium [overflow-wrap:anywhere]">
                          {alert.medicationName} ·{" "}
                          <span className="capitalize text-zone-borderline">
                            {alert.alertType}
                          </span>
                        </div>
                        <div className="num text-xs text-muted-foreground">
                          {alert.patientLabel} · {alert.scheduledDate} at {alert.scheduledTime}
                        </div>
                      </div>
                      {alert.acknowledged ? (
                        <span className="inline-flex items-center gap-1 text-xs text-zone-normal">
                          <Check size={14} /> Seen
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          className={btnQuiet}
                          onClick={() => {
                            setBusy(true);
                            void ackAlert({ data: { alertId: alert.id } })
                              .then((res) => {
                                if (!res.ok) throw new Error(res.reason);
                                void queryClient.invalidateQueries({ queryKey: ["caregiver-state", userId] });
                              })
                              .catch(() => toast.error("Could not acknowledge alert."))
                              .finally(() => setBusy(false));
                          }}
                        >
                          Acknowledge
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No alerts yet. Paired caregivers receive deduplicated alerts here live when a
                  dose is marked skipped or missed.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </RefinedModal>
  );
}
