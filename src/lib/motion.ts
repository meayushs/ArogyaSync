/** Shared spring for every micro-interaction (stiffness 400–500, damping 28–35). */
export const spring = { type: "spring", stiffness: 450, damping: 30 } as const;
export const springSoft = { type: "spring", stiffness: 400, damping: 35 } as const;
export const springSnappy = { type: "spring", stiffness: 500, damping: 28 } as const;

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
