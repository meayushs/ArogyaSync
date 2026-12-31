import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, LoaderCircle, MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useHealth } from "@/lib/health/store";
import { confirmWhatsAppCode, loadWhatsAppStatus, requestWhatsAppCode } from "@/lib/whatsapp.functions";
import { Card } from "./ProfileForm";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

/** Settings panel for linking & verifying a phone number for two-way WhatsApp logging (Confirm-before-Save). */
export function WhatsAppLinkPanel() {
  const { userId, activeProfileId, familyEnabled, isDemo } = useHealth();
  const queryClient = useQueryClient();
  const getStatus = useServerFn(loadWhatsAppStatus);
  const sendCode = useServerFn(requestWhatsAppCode);
  const confirmCode = useServerFn(confirmWhatsAppCode);

  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [awaitingOtp, setAwaitingOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ["whatsapp-status", userId] as const,
    queryFn: () => getStatus(),
    enabled: !isDemo,
    staleTime: 60_000,
  });

  const configured = statusQuery.data?.ok ? statusQuery.data.configured : false;
  const link = statusQuery.data?.ok ? statusQuery.data.link : null;

  const startVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo) return;
    setError(null);
    setBusy(true);
    try {
      const res = await sendCode({
        data: {
          phone: phone.trim(),
          ...(activeProfileId && familyEnabled ? { profileId: activeProfileId } : {}),
        },
      });
      if (!res.ok) {
        setError("Enter a valid phone number in E.164 format (e.g. +919876543210).");
        return;
      }
      setAwaitingOtp(true);
      toast(res.message);
    } catch {
      setError("Could not start WhatsApp verification right now.");
    } finally {
      setBusy(false);
    }
  };

  const submitOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await confirmCode({ data: { phone: phone.trim(), code: code.trim() } });
      if (!res.ok) {
        setError("Invalid or expired 6-digit code. Request a new code and try again.");
        return;
      }
      setAwaitingOtp(false);
      setCode("");
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-status", userId] });
      toast.success("WhatsApp number verified for two-way logging");
    } catch {
      setError("Could not verify that code right now.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="WhatsApp two-way logging"
      lead='Reply with "BP 130/85", "Sugar 118", "Weight 74.5", "SpO2 98", or "taken". Every message waits for your explicit YES confirmation before saving.'
    >
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <MessageCircle size={15} strokeWidth={1.8} className="text-primary" aria-hidden />
            {configured ? "Webhook configured" : "Meta WhatsApp setup pending"}
          </span>
          {link?.verifiedAt && (
            <span className="inline-flex items-center gap-1 rounded-full bg-zone-normal-tint px-2.5 py-0.5 font-medium text-zone-normal">
              <CheckCircle2 size={12} aria-hidden />
              Verified · {link.phoneE164}
            </span>
          )}
        </div>

        {!configured && !isDemo && (
          <p className="rounded-xl bg-secondary/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
            Add <code className="font-mono">WHATSAPP_API_TOKEN</code>,{" "}
            <code className="font-mono">WHATSAPP_PHONE_NUMBER_ID</code>,{" "}
            <code className="font-mono">WHATSAPP_APP_SECRET</code>, and{" "}
            <code className="font-mono">WHATSAPP_VERIFY_TOKEN</code> on Cloudflare Workers to
            activate inbound webhook verification at{" "}
            <code className="font-mono">/api/whatsapp-webhook</code>.
          </p>
        )}

        {!isDemo && (
          <form onSubmit={(e) => void (awaitingOtp ? submitOtp(e) : startVerify(e))} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            {!awaitingOtp ? (
              <label className="grid gap-1 text-xs text-muted-foreground">
                WhatsApp number (E.164)
                <input
                  type="tel"
                  className={`${inputCls} num`}
                  placeholder="+919876543210"
                  value={phone}
                  maxLength={24}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
            ) : (
              <label className="grid gap-1 text-xs text-muted-foreground">
                6-digit verification code sent to {phone}
                <input
                  inputMode="numeric"
                  className={`${inputCls} num`}
                  placeholder="123456"
                  value={code}
                  maxLength={6}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </label>
            )}
            <div className="flex gap-2">
              {awaitingOtp && (
                <button type="button" className={btnQuiet} onClick={() => setAwaitingOtp(false)}>
                  Change
                </button>
              )}
              <button type="submit" disabled={busy || (!awaitingOtp ? phone.trim().length < 8 : code.length !== 6)} className={btnPrimary}>
                {busy && <LoaderCircle {...ic} className="animate-spin motion-reduce:animate-none" />}
                {awaitingOtp ? "Verify code" : "Send code"}
              </button>
            </div>
          </form>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium text-zone-danger">
            {error}
          </p>
        )}
      </div>
    </Card>
  );
}
