/** Opt-in local diagnostics only; no health information, URL, identity or DOM attribution is collected. */
export async function startClientMetrics() {
  const { onCLS, onINP, onLCP } = await import("web-vitals");
  const report = ({ name, value, rating }: { name: string; value: number; rating: string }) => console.info(JSON.stringify({ category: "web-vital", name, value: Math.round(value * 1000) / 1000, rating }));
  onCLS(report); onINP(report); onLCP(report);
}
