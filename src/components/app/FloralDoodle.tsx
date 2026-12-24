import { cn } from "@/lib/utils";

type BloomProps = { cx: number; cy: number; r: number; petals: number; fill: string; core: string; turn?: number };

function Bloom({ cx, cy, r, petals, fill, core, turn = 0 }: BloomProps) {
  return (
    <g>
      {Array.from({ length: petals }, (_, i) => (
        <ellipse
          key={i}
          cx={cx}
          cy={cy - r * 0.56}
          rx={r * 0.3}
          ry={r * 0.46}
          fill={fill}
          transform={`rotate(${turn + (i * 360) / petals} ${cx} ${cy})`}
        />
      ))}
      <circle cx={cx} cy={cy} r={r * 0.24} fill={core} />
    </g>
  );
}

function Leaf({ x, y, length, angle, fill }: { x: number; y: number; length: number; angle: number; fill: string }) {
  const l = length;
  return (
    <path
      d={`M0 0C${l * 0.25} ${-l * 0.34} ${l * 0.8} ${-l * 0.28} ${l} 0C${l * 0.8} ${l * 0.28} ${l * 0.25} ${l * 0.34} 0 0Z`}
      fill={fill}
      transform={`translate(${x} ${y}) rotate(${angle})`}
    />
  );
}

function Tulip({ x, y, fill }: { x: number; y: number; fill: string }) {
  return (
    <path
      d="M-11 0C-13 -13 -9 -20 -7 -23L-3 -14 0 -25 3 -14 7 -23C9 -20 13 -13 11 0 7 7 -7 7 -11 0Z"
      fill={fill}
      transform={`translate(${x} ${y})`}
    />
  );
}

const BLUE = "var(--flora-blue)";
const PERI = "var(--flora-periwinkle)";
const CORAL = "var(--flora-coral)";
const AMBER = "var(--flora-amber)";
const SAGE = "var(--flora-sage)";
const TEAL = "var(--flora-teal)";
const INK = "var(--flora-ink)";

/** Decorative flower bed for the footer corner. Purely visual: hidden from assistive tech and never clickable. */
export function FloralDoodle({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      data-floral
      viewBox="0 0 320 200"
      preserveAspectRatio="xMinYMax meet"
      className={cn("pointer-events-none h-auto select-none dark:opacity-80", className)}
    >
      <g fill="none" stroke={TEAL} strokeWidth="2.5" strokeLinecap="round">
        <path d="M52 200C50 150 60 110 60 74" />
        <path d="M20 200C22 170 18 150 22 132" />
        <path d="M108 200C112 170 106 140 112 118" />
        <path d="M150 200C146 180 150 170 148 158" />
        <path d="M176 200C184 160 170 130 174 100" />
        <path d="M222 200C218 170 226 150 222 124" />
        <path d="M84 200C86 185 82 175 84 164" />
        <path d="M270 200C272 185 268 175 270 166" />
        <path d="M300 200C298 190 302 184 300 176" />
      </g>
      <g>
        <Leaf x={52} y={176} length={46} angle={-150} fill={SAGE} />
        <Leaf x={54} y={150} length={40} angle={-28} fill={TEAL} />
        <Leaf x={110} y={182} length={42} angle={-38} fill={SAGE} />
        <Leaf x={110} y={166} length={34} angle={-146} fill={TEAL} />
        <Leaf x={176} y={170} length={44} angle={-34} fill={TEAL} />
        <Leaf x={178} y={150} length={38} angle={-142} fill={SAGE} />
        <Leaf x={222} y={178} length={44} angle={-150} fill={SAGE} />
        <Leaf x={222} y={160} length={38} angle={-30} fill={TEAL} />
        <Leaf x={270} y={190} length={30} angle={-140} fill={TEAL} />
        <Leaf x={270} y={188} length={30} angle={-40} fill={SAGE} />
        <Leaf x={20} y={184} length={30} angle={-48} fill={TEAL} />
        <Leaf x={148} y={190} length={26} angle={-150} fill={SAGE} />
      </g>
      <Bloom cx={60} cy={70} r={36} petals={6} fill={PERI} core={INK} turn={12} />
      <circle cx={60} cy={70} r={3.2} fill={AMBER} />
      <Bloom cx={112} cy={112} r={25} petals={8} fill={BLUE} core={INK} />
      <Bloom cx={174} cy={96} r={29} petals={5} fill={AMBER} core={CORAL} turn={8} />
      <Bloom cx={148} cy={154} r={17} petals={5} fill={AMBER} core={INK} turn={30} />
      <Bloom cx={222} cy={118} r={27} petals={7} fill={BLUE} core={PERI} turn={6} />
      <circle cx={222} cy={118} r={2.8} fill={INK} />
      <Bloom cx={22} cy={128} r={15} petals={6} fill={CORAL} core={AMBER} />
      <Tulip x={84} y={164} fill={CORAL} />
      <Tulip x={270} y={166} fill={CORAL} />
      <Bloom cx={300} cy={172} r={11} petals={5} fill={PERI} core={AMBER} />
      <g fill={CORAL}>
        <circle cx={128} cy={78} r={3} />
        <circle cx={250} cy={96} r={3} />
        <circle cx={18} cy={90} r={2.5} />
      </g>
      <g fill={AMBER}>
        <circle cx={96} cy={62} r={2.5} />
        <circle cx={206} cy={74} r={2.5} />
      </g>
    </svg>
  );
}
