import { useEffect, useState } from "react";
import QRCode from "qrcode";

/**
 * Renders a scannable, standards-compliant QR code SVG.
 * Always keeps a high-contrast white quiet zone even in Dark Mode so mobile cameras read it reliably.
 */
export function QrCodeSvg({
  value,
  size = 136,
  label = "QR code",
  className = "",
}: {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#141824", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        role="img"
        aria-label={label}
        style={{ width: size, height: size }}
        className={`shimmer rounded-xl bg-white ${className}`}
      />
    );
  }

  return (
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={label}
      className={`h-auto max-w-full rounded-xl border border-border bg-white p-1.5 shadow-sm ${className}`}
    />
  );
}
