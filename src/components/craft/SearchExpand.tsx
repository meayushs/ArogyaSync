import { motion, useReducedMotion } from "framer-motion";
import { Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { spring } from "@/lib/motion";

/** Circular search button that expands smoothly into a focused input and closes when empty. */
export function SearchExpand({
  value,
  onChange,
  label,
  placeholder,
  width = 240,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  width?: number;
}) {
  const reduced = useReducedMotion();
  const { draft, update, clear } = useDebouncedInput(value, onChange);
  const [open, setOpen] = useState(value.length > 0);
  const input = useRef<HTMLInputElement>(null);
  const expanded = open || draft.length > 0;
  // On phones the field fills its row, and the text is 16px so iOS does not zoom in.
  const phone = useIsMobile();

  return (
    <motion.div
      initial={false}
      animate={{ width: expanded ? (phone ? "100%" : width) : phone ? 44 : 40 }}
      transition={reduced ? { duration: 0 } : spring}
      className="flex h-10 shrink-0 items-center overflow-hidden rounded-full border bg-card focus-within:border-primary max-md:h-11"
    >
      <button
        type="button"
        aria-label={expanded ? "Focus search" : label}
        aria-expanded={expanded}
        onClick={() => {
          setOpen(true);
          input.current?.focus();
        }}
        className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground outline-hidden hover:text-foreground focus-visible:text-primary max-md:size-11"
      >
        <Search aria-hidden size={16} strokeWidth={1.5} />
      </button>
      <input
        ref={input}
        type="search"
        value={draft}
        onChange={(e) => update(e.target.value)}
        onBlur={() => {
          if (!draft) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            clear();
            setOpen(false);
            input.current?.blur();
          }
        }}
        aria-label={label}
        aria-hidden={!expanded}
        placeholder={placeholder}
        tabIndex={expanded ? 0 : -1}
        className="min-w-0 flex-1 bg-transparent text-base outline-hidden md:text-sm placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {expanded && draft && (
        <button
          type="button"
          aria-label="Clear search"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            clear();
            setOpen(false);
            input.current?.blur();
          }}
          className="mr-1 grid size-8 shrink-0 place-items-center rounded-full max-md:mr-0 max-md:size-11 text-muted-foreground outline-hidden hover:text-foreground"
        >
          <X aria-hidden size={14} strokeWidth={1.5} />
        </button>
      )}
    </motion.div>
  );
}
