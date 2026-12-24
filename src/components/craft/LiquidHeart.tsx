import { motion } from "framer-motion";
import { useId } from "react";
import type { Zone } from "@/lib/health/types";
import { ZONE_COLOR, ZONE_LABEL, ZONE_TINT } from "@/lib/health/zones";
import { springSoft } from "@/lib/motion";

// A symmetric 24-unit heart, centred and scaled into the 100-unit drawing area.
const HEART =
  "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z";
const PLACE = "translate(-2.8 -2.8) scale(4.4)";

// One 100-unit wavelength repeated three times, so sliding by 100 loops without a seam.
const wave = (amp: number) =>
  `M-100 0 Q-75 ${-amp} -50 0 T0 0 T50 0 T100 0 T150 0 T200 0 V120 H-100 Z`;

/** Balance gauge: a thin heart outline in a round white badge, filled to the current level in the zone colour. */
export function LiquidHeart({ zone, level, size = 60 }: { zone: Zone; level: number; size?: number }) {
  const id = useId();
  const color = ZONE_COLOR[zone];
  const y = 90 - Math.min(1, Math.max(0, level)) * 80;
  const inner = Math.round(size * 0.56);
  return (
    <span
      role="img"
      aria-label={`Vital balance: ${ZONE_LABEL[zone]}`}
      className="grid shrink-0 place-items-center rounded-full border bg-card shadow-card"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" width={inner} height={inner} aria-hidden>
        <defs>
          <clipPath id={id}>
            <path d={HEART} transform={PLACE} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id})`}>
          <rect width="100" height="100" style={{ fill: ZONE_TINT[zone], transition: "fill 700ms ease" }} />
          <motion.g initial={false} animate={{ y }} transition={springSoft}>
            <path className="wave-back" d={wave(4)} style={{ fill: color, opacity: 0.35, transition: "fill 700ms ease" }} />
            <g transform="translate(0 3)">
              <path className="wave-front" d={wave(3)} style={{ fill: color, opacity: 0.85, transition: "fill 700ms ease" }} />
            </g>
          </motion.g>
        </g>
        <path
          d={HEART}
          transform={PLACE}
          fill="none"
          stroke="var(--border)"
          strokeWidth={1.75}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}
