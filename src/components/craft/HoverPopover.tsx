import * as Popover from "@radix-ui/react-popover";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { spring } from "@/lib/motion";
import { caretCls } from "./Caret";

const GRACE_MS = 180;

/**
 * Floating card that opens when the pointer rests on its button and grows out of it.
 * Leaving starts a short grace period so the cursor can cross the gap into the card.
 * A click pins it open, and on touch screens the click alone opens and closes it.
 */
export function HoverPopover({
  trigger,
  label,
  children,
}: {
  trigger: ReactNode;
  label: string;
  children: (close: () => void) => ReactNode;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  // Read by the handlers below: a hover and a click can arrive before the card has re-rendered.
  const isOpen = useRef(false);
  const byHover = useRef(false);
  const show = (next: boolean) => {
    isOpen.current = next;
    if (!next) byHover.current = false;
    setOpen(next);
  };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hold = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => hold, []);

  const enter = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    hold();
    if (!isOpen.current) {
      show(true);
      byHover.current = true;
    }
  };
  const leave = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || !byHover.current) return;
    hold();
    timer.current = setTimeout(() => show(false), GRACE_MS);
  };
  const close = () => {
    hold();
    show(false);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        hold();
        if (!next) show(false);
      }}
    >
      <Popover.Trigger
        asChild
        onPointerEnter={enter}
        onPointerLeave={leave}
        onClick={(e) => {
          // Handled here so that a click on a card already opened by hover pins it instead of closing it.
          e.preventDefault();
          hold();
          if (isOpen.current && byHover.current) {
            byHover.current = false;
            return;
          }
          show(!isOpen.current);
        }}
      >
        {trigger}
      </Popover.Trigger>
      <AnimatePresence>
        {open && (
          <Popover.Portal forceMount>
            <Popover.Content
              forceMount
              asChild
              side="bottom"
              align="end"
              sideOffset={10}
              collisionPadding={12}
              aria-label={label}
              onPointerEnter={enter}
              onPointerLeave={leave}
              onOpenAutoFocus={(e) => {
                // Opening on hover must not pull the keyboard focus away from where it was.
                if (byHover.current) e.preventDefault();
              }}
            >
              <motion.div
                initial={reduced ? false : { opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: reduced ? 1 : 0.94 }}
                transition={reduced ? { duration: 0 } : spring}
                style={{ transformOrigin: "var(--radix-popover-content-transform-origin)" }}
                className="z-50 max-h-(--radix-popover-content-available-height) w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-pop outline-hidden"
              >
                {children(close)}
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
