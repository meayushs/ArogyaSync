import { motion } from "framer-motion";
import { useId } from "react";
import type { Zone } from "@/lib/health/types";
import { ZONE_COLOR, ZONE_LABEL, ZONE_TINT } from "@/lib/health/zones";
import { springSoft } from "@/lib/motion";

const HEART =
  "M50 89 C22 68 7 50 7 32 C7 18 18 8 31 8 C39.5 8 46.5 12.5 50 20 C53.5 12.5 60.5 8 69 8 C82 8 93 18 93 32 C93 50 78 68 50 89 Z";

// One 100-unit wavelength repeated three times, so sliding by 100 loops without a seam.
const wave = (amp: number) =>
  `M-100 0 Q-75 ${-amp} -50 0 T0 0 T50 0 T100 0 T150 0 T200 0 V120 H-100 Z`;

/** Heart outline holding a two-layer fluid whose level and colour follow the current balance. */
export function LiquidHeart({ zone, level, size = 128 }: { zone: Zone; level: number; size?: number }) {
  const id = useId();
  const color = ZONE_COLOR[zone];
  const y = 92 - Math.min(1, Math.max(0, level)) * 80;
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label={`Vital balance: ${ZONE_LABEL[zone]}`}
      className="shrink-0"
    >
      <defs>
        <clipPath id={id}>
          <path d={HEART} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" style={{ fill: ZONE_TINT[zone], transition: "fill 700ms ease" }} />
        <motion.g initial={false} animate={{ y }} transition={springSoft}>
          <path className="wave-back" d={wave(5)} style={{ fill: color, opacity: 0.38, transition: "fill 700ms ease" }} />
          <g transform="translate(0 3)">
            <path className="wave-front" d={wave(3.5)} style={{ fill: color, opacity: 0.9, transition: "fill 700ms ease" }} />
          </g>
        </motion.g>
      </g>
      <path d={HEART} fill="none" stroke="var(--foreground)" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
