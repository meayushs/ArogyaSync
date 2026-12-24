/** Self-contained branding: no image request or opaque background. */
export function BrandLogo() {
  return (
    <span role="img" aria-label="ArogyaSync" className="inline-flex shrink-0 items-center gap-2 font-sans">
      <svg aria-hidden="true" viewBox="0 0 64 64" className="size-8 shrink-0 md:size-10">
        <rect width="64" height="64" rx="14" fill="var(--brand-badge)" />
        <path d="M30 17C23 9 11 13 11 24c0 7 7 14 21 27 3 0 6-3 8-6" fill="none" stroke="var(--brand-heart)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="m28 24 8-8c7-7 17-2 17 8 0 7-7 14-17 23" fill="none" stroke="var(--brand-sky)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M20 33h7l2-2 2 4 3-10 3 13 2-5h5" fill="none" stroke="var(--brand-pulse)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="block whitespace-nowrap">
        <span className="block text-base font-bold leading-none tracking-[-0.04em] sm:text-lg lg:text-[22px]">
          <span className="text-brand-name">Arogya</span><span className="text-brand-sync">Sync</span>
        </span>
        <span aria-hidden="true" className="mt-1 hidden text-[10px] leading-none tracking-tight text-muted-foreground sm:block">
          Health tracking · Tailored diet plans
        </span>
      </span>
    </span>
  );
}