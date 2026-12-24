import { BrandMark } from "./BrandMark";

/** Transparent vector branding; Lexend is scoped to the logo lettering. */
export function BrandLogo() {
  return (
    <span role="img" aria-label="ArogyaSync" className="inline-flex shrink-0 select-none items-center gap-2 sm:gap-2.5">
      <BrandMark className="size-7 md:size-8" />
      <span aria-hidden="true" className="whitespace-nowrap font-brand text-[18px] font-medium leading-none tracking-[-0.02em] text-brand-name md:text-[21px]">
        ArogyaSync
      </span>
    </span>
  );
}