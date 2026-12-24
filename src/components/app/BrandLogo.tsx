import logo from "@/assets/arogyasync-logo.png.asset.json";

/** Reserve the supplied image's proportions before it loads. */
export function BrandLogo() {
  return (
    <img
      src={logo.url}
      alt="ArogyaSync"
      loading="eager"
      width={1040}
      height={320}
      className="h-8 w-auto max-w-full object-contain md:h-10"
    />
  );
}