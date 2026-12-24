import { useEffect, useRef } from "react";
import { OTP_LENGTH, otpDigits } from "@/lib/auth-rules";
import { cn } from "@/lib/utils";

export const EMPTY_OTP: string[] = Array.from({ length: OTP_LENGTH }, () => "");

/** One box per digit: typing moves forward, Backspace moves back, a pasted code fills every box. */
export function OtpInput({
  value,
  onChange,
  label,
  invalid = false,
  disabled = false,
  describedBy,
  className,
}: {
  /** One entry per box; an empty string is an empty box. */
  value: readonly string[];
  onChange: (next: string[]) => void;
  label: string;
  invalid?: boolean;
  disabled?: boolean;
  describedBy?: string;
  className?: string;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const focus = (i: number) => boxes.current[Math.min(OTP_LENGTH - 1, Math.max(0, i))]?.focus();

  useEffect(() => {
    boxes.current[0]?.focus();
  }, []);

  /** Writes `digits` into the boxes starting at `from` and moves focus past them. */
  const write = (from: number, digits: string) => {
    const next = [...value];
    digits.split("").forEach((d, k) => {
      if (from + k < OTP_LENGTH) next[from + k] = d;
    });
    onChange(next);
    focus(from + digits.length);
  };

  return (
    <div role="group" aria-label={label} className={cn("grid grid-cols-6 gap-2 sm:gap-2.5", className)}>
      {Array.from({ length: OTP_LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          value={value[i] ?? ""}
          disabled={disabled}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1} of ${OTP_LENGTH}`}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const digits = otpDigits(e.target.value);
            if (!digits) {
              const next = [...value];
              next[i] = "";
              return onChange(next);
            }
            // A full code from the keyboard's suggestion bar lands in one box: spread it out.
            write(digits.length === OTP_LENGTH ? 0 : i, digits);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !value[i] && i > 0) {
              e.preventDefault();
              const next = [...value];
              next[i - 1] = "";
              onChange(next);
              focus(i - 1);
            } else if (e.key === "ArrowLeft" && i > 0) {
              e.preventDefault();
              focus(i - 1);
            } else if (e.key === "ArrowRight" && i < OTP_LENGTH - 1) {
              e.preventDefault();
              focus(i + 1);
            }
          }}
          onPaste={(e) => {
            const digits = otpDigits(e.clipboardData.getData("text"));
            e.preventDefault();
            if (digits) write(digits.length === OTP_LENGTH ? 0 : i, digits);
          }}
          className={cn(
            "num h-13 w-full min-w-0 rounded-xl border bg-card text-center text-2xl font-semibold text-foreground caret-primary outline-hidden transition-colors focus:border-primary focus:ring-2 focus:ring-primary/25 disabled:opacity-60 sm:h-14",
            invalid && "border-zone-danger",
          )}
        />
      ))}
    </div>
  );
}
