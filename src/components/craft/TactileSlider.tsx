import * as Slider from "@radix-ui/react-slider";
import { cn } from "@/lib/utils";

/** Pill track with tick marks on the unfilled side and a raised thumb with an inner dot. */
export function TactileSlider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  valueText,
  unset = false,
  className,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  label: string;
  /** Spoken value, for example "14 days". */
  valueText?: string;
  /** No value chosen yet: the thumb rests without a fill until it is moved. */
  unset?: boolean;
  className?: string;
}) {
  const safe = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  return (
    <Slider.Root
      value={[safe]}
      min={min}
      max={max}
      step={step}
      onValueChange={(next) => {
        const v = next[0];
        if (v !== undefined) onChange(v);
      }}
      className={cn("relative flex h-7 w-full touch-none select-none items-center max-md:h-11", className)}
    >
      <Slider.Track className="ticks relative h-3 grow overflow-hidden rounded-full border bg-secondary">
        <Slider.Range
          className={cn("absolute h-full rounded-full bg-primary", unset && "opacity-0")}
        />
      </Slider.Track>
      <Slider.Thumb
        aria-label={label}
        {...(valueText ? { "aria-valuetext": valueText } : {})}
        className="tap relative grid size-6 cursor-grab place-items-center rounded-full border border-knob-border bg-knob shadow-knob outline-hidden transition-transform duration-150 hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring active:scale-95 active:cursor-grabbing"
      >
        <span
          className={cn(
            "size-2.5 rounded-full transition-colors",
            unset ? "bg-input" : "bg-primary",
          )}
        />
      </Slider.Thumb>
    </Slider.Root>
  );
}
