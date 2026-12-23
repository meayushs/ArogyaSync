import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from "framer-motion";
import type { ReactNode } from "react";
import { clamp, springSoft } from "@/lib/motion";
import { cn } from "@/lib/utils";

const MAX = 6;

/** Tilts with how fast the cursor crosses it or the page scrolls, clamped to ±6°, and settles flat at rest. */
export function VelocityTilt({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const vx = useVelocity(px);
  const vy = useVelocity(py);
  const { scrollY } = useScroll();
  const scrollV = useVelocity(scrollY);

  const targetY = useTransform(vx, (v) => clamp(v / 110, -MAX, MAX));
  const targetX = useTransform<number, number>([vy, scrollV], ([pointer, scroll]) =>
    clamp(-(pointer ?? 0) / 110 + (scroll ?? 0) / 320, -MAX, MAX),
  );
  const rotateX = useSpring(targetX, springSoft);
  const rotateY = useSpring(targetY, springSoft);

  return (
    <div className={cn("[perspective:900px]", className)}>
      <motion.div
        className="h-full"
        style={reduce ? {} : { rotateX, rotateY, transformStyle: "preserve-3d" }}
        onPointerEnter={(e) => {
          px.jump(e.clientX);
          py.jump(e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          px.set(e.clientX);
          py.set(e.clientY);
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}
