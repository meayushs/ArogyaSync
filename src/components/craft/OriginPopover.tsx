import * as Popover from "@radix-ui/react-popover";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useState, type ReactNode } from "react";
import { spring } from "@/lib/motion";
import { caretCls } from "./Caret";

/** Floating white card with a pointer, growing out of the button that opened it. */
export function OriginPopover({
  trigger,
  label,
  children,
  align = "center",
  side = "top",
}: {
  trigger: ReactNode;
  label: string;
  children: (close: () => void) => ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom";
}) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <AnimatePresence>
        {open && (
          <Popover.Portal forceMount>
            <Popover.Content
              forceMount
              asChild
              side={side}
              align={align}
              sideOffset={10}
              collisionPadding={12}
              aria-label={label}
            >
              <motion.div
                initial={reduced ? false : { opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: reduced ? 1 : 0.94 }}
                transition={reduced ? { duration: 0 } : { ...spring, damping: 35 }}
                style={{ transformOrigin: "var(--radix-popover-content-transform-origin)" }}
                className="z-50 max-h-(--radix-popover-content-available-height) w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border bg-popover p-4 text-popover-foreground shadow-pop outline-hidden"
              >
                {children(() => setOpen(false))}
                <Popover.Arrow asChild>
                  <span className={caretCls} />
                </Popover.Arrow>
              </motion.div>
            </Popover.Content>
          </Popover.Portal>
        )}
      </AnimatePresence>
    </Popover.Root>
  );
}
