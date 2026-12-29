/** Shared spring for every micro-interaction (stiffness 400–500, damping 28–35). */
export const spring = { type: "spring", stiffness: 450, damping: 30 } as const;
/** The sliding tab pill: quick and without overshoot, so it lands together with the page. */
export const springNav = { type: "spring", stiffness: 450, damping: 36, mass: 0.8 } as const;
export const springSoft = { type: "spring", stiffness: 400, damping: 35 } as const;
export const springSnappy = { type: "spring", stiffness: 500, damping: 28 } as const;
/** Shared deceleration curve for crisp route and section enter transitions. */
export const easeDecel = [0.22, 1, 0.36, 1] as const;

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
