import { motion } from "framer-motion";
import { Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { spring } from "@/lib/motion";

/** Circular search button that springs open into a focused input and closes when empty. */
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
  const [open, setOpen] = useState(value.length > 0);
  const input = useRef<HTMLInputElement>(null);
  const expanded = open || value.length > 0;

  return (
    <motion.div
      initial={false}
      animate={{ width: expanded ? width : 40 }}
      transition={spring}
      className="flex h-10 shrink-0 items-center overflow-hidden rounded-full border bg-card focus-within:border-primary"
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={expanded}
        onClick={() => {
          setOpen(true);
          input.current?.focus();
        }}
        className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground outline-hidden hover:text-foreground focus-visible:text-primary"
      >
        <Search size={16} strokeWidth={1.5} />
      </button>
      <input
        ref={input}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (!value) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            onChange("");
            setOpen(false);
            input.current?.blur();
          }
        }}
        aria-label={label}
        placeholder={placeholder}
        tabIndex={expanded ? 0 : -1}
        className="min-w-0 flex-1 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {expanded && value && (
        <button
          type="button"
          aria-label="Clear search"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange("");
            setOpen(false);
            input.current?.blur();
          }}
          className="mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground outline-hidden hover:text-foreground"
        >
          <X size={14} strokeWidth={1.5} />
        </button>
      )}
    </motion.div>
  );
}
