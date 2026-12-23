export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <path
        d="M16 24.5 C9.5 19.8 6.5 16 6.5 12.2 C6.5 9.3 8.8 7.2 11.4 7.2 C13.4 7.2 15.1 8.3 16 10.1 C16.9 8.3 18.6 7.2 20.6 7.2 C23.2 7.2 25.5 9.3 25.5 12.2 C25.5 16 22.5 19.8 16 24.5 Z"
        fill="none"
        stroke="var(--primary-foreground)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M9.5 15.5 Q12.75 13 16 15.5 T22.5 15.5" fill="none" stroke="var(--primary-foreground)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
