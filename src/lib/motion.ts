/** Shared spring for every micro-interaction (stiffness 400–500, damping 28–35). */
export const spring = { type: "spring", stiffness: 450, damping: 30 } as const;
/** The sliding tab pill: quick and without overshoot, so it lands together with the page. */
export const springNav = { type: "spring", stiffness: 450, damping: 36, mass: 0.8 } as const;
export const springSoft = { type: "spring", stiffness: 400, damping: 35 } as const;
export const springSnappy = { type: "spring", stiffness: 500, damping: 28 } as const;

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Reference dimensions of a single 3-column KayaSaiyam AI card (MealSwaps). */
export const TILT_REF_WIDTH = 380;
export const TILT_REF_HEIGHT = 240;

/**
 * Scales tilt angles and velocity sensitivity proportionally to card size so a wide card's
 * left/right and top/bottom edges move the same visual distance (px) as a narrow KayaSaiyam AI card.
 */
export function tiltScaleForSize(width: number, height: number): { scaleX: number; scaleY: number } {
  const scaleY = width > 0 ? clamp(TILT_REF_WIDTH / width, 0.25, 1) : 1;
  const scaleX = height > 0 ? clamp(TILT_REF_HEIGHT / height, 0.5, 1) : 1;
  return { scaleX, scaleY };
}
