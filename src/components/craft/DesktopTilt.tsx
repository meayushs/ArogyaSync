import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const SPRING = { stiffness: 260, damping: 24, mass: 0.6 } as const;
const MAX_DEG = 3;

/**
 * Restrained desktop-only pointer micro-tilt wrapper (clamped to <= 3deg).
 * Automatically disabled on touch devices and when prefers-reduced-motion is enabled.
 */
export function DesktopTilt({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [finePointer, setFinePointer] = useState(false);

  const rxRaw = useMotionValue(0);
  const ryRaw = useMotionValue(0);
  const rotateX = useSpring(rxRaw, SPRING);
  const rotateY = useSpring(ryRaw, SPRING);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sync = () => setFinePointer(mql.matches);
    sync();
    mql.addEventListener("change", sync);
    return () => mql.removeEventListener("change", sync);
  }, []);

  const enabled = finePointer && !reduced;

  return (
    <div {...(enabled ? { style: { perspective: 900 } } : {})} className={cn("inline-block", className)}>
      <motion.div
        {...(enabled
          ? { style: { rotateX, rotateY, transformStyle: "preserve-3d" as const } }
          : {})}
        onPointerMove={(e) => {
          if (!enabled) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const px = (e.clientX - rect.left) / rect.width - 0.5;
          const py = (e.clientY - rect.top) / rect.height - 0.5;
          rxRaw.set(-py * MAX_DEG * 2);
          ryRaw.set(px * MAX_DEG * 2);
        }}
        onPointerLeave={() => {
          rxRaw.set(0);
          ryRaw.set(0);
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}
