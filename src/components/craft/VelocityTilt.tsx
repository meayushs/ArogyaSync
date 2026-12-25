import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from "framer-motion";
import { useEffect, useRef, type ReactNode } from "react";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import { clamp, springSoft, tiltScaleForSize } from "@/lib/motion";
import { cn } from "@/lib/utils";

const MAX = 6;

/**
 * Tilts with how fast the cursor crosses it or the page scrolls, clamped to ±6°, and settles flat at rest.
 * With `matchEdgeDepth`, angles and velocity sensitivity scale inversely with card width/height relative
 * to a single KayaSaiyam AI grid card so wide cards share the exact same perceived bend depth and calm speed.
 * Touch screens have no cursor, and tilting while a finger scrolls costs smoothness, so there it stays flat.
 */
export function VelocityTilt({
  children,
  className,
  matchEdgeDepth = false,
}: {
  children: ReactNode;
  className?: string;
  /** Scale tilt angles and velocity sensitivity to match a narrow KayaSaiyam AI card's edge displacement. */
  matchEdgeDepth?: boolean;
}) {
  const coarse = useCoarsePointer();
  if (coarse) return <div className={className}>{children}</div>;
  return (
    <Tilt className={className} matchEdgeDepth={matchEdgeDepth}>
      {children}
    </Tilt>
  );
}

function Tilt({
  children,
  className,
  matchEdgeDepth,
}: {
  children: ReactNode;
  className?: string | undefined;
  matchEdgeDepth: boolean;
}) {
  const reduce = useReducedMotion();
  const frameRef = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const scaleX = useMotionValue(1);
  const scaleY = useMotionValue(1);
  const vx = useVelocity(px);
  const vy = useVelocity(py);
  const { scrollY } = useScroll();
  const scrollV = useVelocity(scrollY);

  useEffect(() => {
    if (!matchEdgeDepth) {
      scaleX.set(1);
      scaleY.set(1);
      return;
    }
    const el = frameRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const next = tiltScaleForSize(rect.width, rect.height);
      scaleX.set(next.scaleX);
      scaleY.set(next.scaleY);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [matchEdgeDepth, scaleX, scaleY]);

  const targetY = useTransform<number, number>([vx, scaleY], ([v, s]) => {
    const factor = s ?? 1;
    const maxY = MAX * factor;
    return clamp(((v ?? 0) / 110) * factor, -maxY, maxY);
  });
  const targetX = useTransform<number, number>([vy, scrollV, scaleX], ([pointer, scroll, s]) => {
    const factor = s ?? 1;
    const maxX = MAX * factor;
    return clamp((-(pointer ?? 0) / 110 + (scroll ?? 0) / 320) * factor, -maxX, maxX);
  });
  const rotateX = useSpring(targetX, springSoft);
  const rotateY = useSpring(targetY, springSoft);

  return (
    <div ref={frameRef} className={cn("[perspective:900px]", className)}>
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
