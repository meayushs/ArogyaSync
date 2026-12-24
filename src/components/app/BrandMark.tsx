import { useId } from "react";

/** The two curved halves share a transparent, rounded cross silhouette. */
export function BrandMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className={`shrink-0 ${className}`}>
      <defs>
        <linearGradient id={`${id}-cobalt`} x1="16" y1="4" x2="36" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--brand-cobalt-start)" />
          <stop offset="1" stopColor="var(--brand-cobalt-end)" />
        </linearGradient>
        <linearGradient id={`${id}-sky`} x1="29" y1="23" x2="55" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--brand-sky-start)" />
          <stop offset="1" stopColor="var(--brand-sky-end)" />
        </linearGradient>
      </defs>
      <path d="M21 21V10Q21 2 29 2H40Q43 2 43 5V21C29 21 21 29 21 43H5Q2 43 2 40V29Q2 21 10 21Z" fill={`url(#${id}-cobalt)`} />
      <path d="M43 21H59Q62 21 62 24V35Q62 43 54 43H43V54Q43 62 35 62H24Q21 62 21 59V43C21 29 29 21 43 21Z" fill={`url(#${id}-sky)`} />
      <path d="M43 21C29 21 21 29 21 43C35 43 43 35 43 21Z" fill="var(--brand-overlap)" fillOpacity="0.64" />
    </svg>
  );
}
