import * as Menu from "@radix-ui/react-dropdown-menu";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { caretCls } from "./Caret";

export interface OriginMenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  checked?: boolean;
  hint?: string;
}

/** Menu that grows out of the exact button that opened it. */
export function OriginMenu({
  trigger,
  items,
  align = "end",
  label,
}: {
  trigger: ReactNode;
  items: OriginMenuItem[];
  align?: "start" | "center" | "end";
  label: string;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const selectable = items.some((i) => i.checked !== undefined);
  return (
    <Menu.Root open={open} onOpenChange={setOpen} modal={false}>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <AnimatePresence>
        {open && (
          <Menu.Portal forceMount>
            <Menu.Content
              forceMount
              asChild
              align={align}
              sideOffset={10}
              collisionPadding={12}
              aria-label={label}
            >
              <motion.div
                initial={reduced ? false : { opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: reduced ? 1 : 0.94 }}
                transition={reduced ? { duration: 0 } : spring}
                style={{ transformOrigin: "var(--radix-dropdown-menu-content-transform-origin)" }}
                className="z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-52 max-w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-pop outline-hidden"
              >
                {items.map((item) => (
                  <Menu.Item
                    key={item.label}
                    onSelect={item.onSelect}
                    className={cn(
                      "flex cursor-default select-none items-center gap-2.5 rounded-full px-3 py-2 text-sm max-md:py-3 outline-hidden data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground",
                    )}
                  >
                    {selectable && (
                      <span className="grid size-4 shrink-0 place-items-center">
                        {item.checked && <Check size={14} strokeWidth={1.5} />}
                      </span>
                    )}
                    {item.icon}
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.hint && (
                      <span className="num shrink-0 text-xs text-muted-foreground">{item.hint}</span>
                    )}
                  </Menu.Item>
                ))}
                <Menu.Arrow asChild>
                  <span className={caretCls} />
                </Menu.Arrow>
              </motion.div>
            </Menu.Content>
          </Menu.Portal>
        )}
      </AnimatePresence>
    </Menu.Root>
  );
}
