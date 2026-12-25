import { cn } from "@/lib/utils";

export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = (words[0]?.[0] ?? "") + (words.length > 1 ? (words.at(-1)?.[0] ?? "") : "");
  return letters.toUpperCase() || "?";
}

/** Round profile picture, or the person's initials when none was uploaded. */
export function Avatar({
  name,
  src,
  className,
  initialsClassName = "text-xs",
}: {
  name: string;
  src?: string | null | undefined;
  className?: string;
  initialsClassName?: string;
}) {
  return (
    <span
      className={cn(
        "grid size-9 shrink-0 place-items-center overflow-hidden rounded-full border bg-card text-foreground shadow-card",
        className,
      )}
    >
      {src ? (
        <img width={36} height={36} loading="lazy" decoding="async" src={src} alt="" className="size-full object-cover" />
      ) : (
        <span aria-hidden className={cn("heading leading-none tracking-normal", initialsClassName)}>
          {initialsOf(name)}
        </span>
      )}
    </span>
  );
}
