import { motion, useReducedMotion } from "framer-motion";
import { useId } from "react";
import type { Zone } from "@/lib/health/types";
import { ZONE_COLOR, ZONE_LABEL, ZONE_TINT } from "@/lib/health/zones";
import { springSoft } from "@/lib/motion";

// Clean, symmetric 24x24 heart silhouette (bounds: x 2..22, y 3..21, height 18).
const HEART =
  "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z";

// Symmetric 24x24 heart centered cleanly inside the 100x100 viewBox (bounds: x 6.5..93.5, y 10.9..89.1).
const PLACE_100 = "translate(-2.2 -2.2) scale(4.35)";
const wave100 = (amp: number) =>
  `M-100 0 Q-75 ${-amp} -50 0 T0 0 T50 0 T100 0 T150 0 T200 0 V120 H-100 Z`;

/**
 * Medical-grade liquid-fill heart gauge.
 * - Optically centered with a crisp, clearly visible zone-tinted silhouette outline at any percentage.
 * - Two calm GPU-composited wave layers clipped inside the heart path (4.8s & 6s linear drift).
 * - Automatically stays static under `prefers-reduced-motion: reduce`.
 */
export function LiquidHeart({
  zone,
  level,
  size = 60,
  naked = false,
  neutral = false,
}: {
  zone: Zone;
  /** Fill fraction from 0 to 1. */
  level: number;
  size?: number;
  /** Omit the circular white badge frame when nested inside another pill/mini-card. */
  naked?: boolean;
  /** Calm empty/no-data outline with zero colored fill. */
  neutral?: boolean;
}) {
  const reduced = useReducedMotion();
  const clipId = useId();
  const color = neutral ? "var(--muted-foreground)" : ZONE_COLOR[zone];
  const clamped = neutral ? 0 : Math.min(1, Math.max(0, level));
  // Heart spans y ≈ 11..89 (78 units tall) inside the 100x100 viewBox.
  const y = 89 - clamped * 78;
  const svgSize = naked ? size : Math.round(size * 0.58);

  const svg = (
    <svg
      viewBox="0 0 100 100"
      width={svgSize}
      height={svgSize}
      className="block shrink-0 overflow-visible"
      aria-hidden
    >
      <defs>
        <clipPath id={clipId}>
          <path d={HEART} transform={PLACE_100} />
        </clipPath>
      </defs>
      {/* Subtle full-heart interior track so the silhouette stays crisp at every percentage */}
      <g clipPath={`url(#${clipId})`}>
        <rect
          width="100"
          height="100"
          style={{
            fill: neutral ? "var(--secondary)" : ZONE_TINT[zone],
            transition: "fill 500ms ease",
          }}
        />
        {!neutral && (
          <motion.g
            initial={false}
            animate={{ y }}
            transition={reduced ? { duration: 0 } : springSoft}
          >
            <path
              className="wave-back"
              d={wave100(3.5)}
              style={{ fill: color, opacity: 0.42, transition: "fill 500ms ease" }}
            />
            <g transform="translate(0 2.5)">
              <path
                className="wave-front"
                d={wave100(2.6)}
                style={{ fill: color, opacity: 0.92, transition: "fill 500ms ease" }}
              />
            </g>
          </motion.g>
        )}
      </g>
      {/* Crisp outer outline for unmistakable silhouette contrast */}
      <path
        d={HEART}
        transform={PLACE_100}
        fill="none"
        stroke={color}
        strokeOpacity={neutral ? 0.5 : 0.65}
        strokeWidth={1.85}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );

  if (naked) {
    return (
      <span
        role="img"
        aria-label={neutral ? "Health score balance: No data yet" : `Health score balance: ${ZONE_LABEL[zone]}`}
        className="inline-flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        {svg}
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={`Vital balance: ${ZONE_LABEL[zone]}`}
      className="inline-flex shrink-0 items-center justify-center rounded-full border bg-card shadow-card"
      style={{ width: size, height: size }}
    >
      {svg}
    </span>
  );
}
