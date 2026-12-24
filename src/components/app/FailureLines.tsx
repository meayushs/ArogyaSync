import { FAILURE_TEXT, type KayaFailure } from "@/lib/health/kaya";

/** Why KayaSaiyam AI could not answer, followed by the message the service itself gave. */
export function FailureLines({ reason, detail }: { reason: KayaFailure; detail: string | null }) {
  return (
    <div className="grid gap-1">
      <p className="text-zone-danger">{FAILURE_TEXT[reason]}</p>
      {detail && <p className="num break-words text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}
