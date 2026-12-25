import { useHealth } from "@/lib/health/store";
import { btnQuiet } from "./styles";
/** Never imply a partial history is complete. Older pages load only on request. */
export function RecordCoverage() {
  const { hasMore, loadingMore, loadMore, entries } = useHealth();
  if (!hasMore) return null;
  return <div role="status" className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
    <p className="text-sm text-muted-foreground">Showing {entries.length} recent records. Load older records to include them in summaries, searches and trends.</p>
    <button type="button" disabled={loadingMore} onClick={() => void loadMore()} className={`${btnQuiet} min-h-11 shrink-0`}>{loadingMore ? "Loading older records..." : "Load more records"}</button>
  </div>;
}
