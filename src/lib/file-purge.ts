import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Deletes files queued in site.resume_purge_queue (erased / expired applications, removed documents)
 * through the Storage API. The publishable key may delete only queued objects (storage policy
 * site_files_purge_delete); the queue entry is dropped only once the object is really gone.
 */
export async function purgeQueuedFiles(supabase: SupabaseClient, gate: string): Promise<{ deleted: number; failed: number }> {
  const { data, error } = await supabase.rpc("site_purge_files_list", { p_gate: gate });
  if (error) throw new Error(`list failed: ${error.code ?? "unknown"}`);
  const queued = (data ?? []) as { bucket: string; path: string }[];
  let failed = 0;
  for (const bucket of new Set(queued.map((q) => q.bucket))) {
    const paths = queued.filter((q) => q.bucket === bucket).map((q) => q.path);
    const { error: rmErr } = await supabase.storage.from(bucket).remove(paths);
    if (rmErr) failed += paths.length;
  }
  if (queued.length) await supabase.rpc("site_purge_files_done", { p_gate: gate, p_paths: queued.map((q) => q.path) });
  return { deleted: queued.length - failed, failed };
}
