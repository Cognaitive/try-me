import { getSupabaseServer } from "@/lib/supabase";

export type JobSummary = {
  slug: string;
  title: string;
  location: string;
  employmentType: string;
  summary: string;
};

export type Job = JobSummary & {
  body: string;
  screeningUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export async function listJobs(): Promise<JobSummary[]> {
  const supabase = getSupabaseServer();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("site_jobs");
  if (error) {
    console.error("[jobs] list failed:", error.message);
    return [];
  }
  return (data as JobSummary[]) ?? [];
}

export async function getJob(slug: string): Promise<Job | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const supabase = getSupabaseServer();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("site_job", { p_slug: slug });
  if (error) {
    console.error("[jobs] get failed:", error.message);
    return null;
  }
  return (data as Job | null) ?? null;
}

export type JobBlock = { kind: "h2"; text: string } | { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/** Parses the plain-text job body ("## " headings, "- " bullets, blank-line paragraphs). */
export function parseJobBody(body: string): JobBlock[] {
  const blocks: JobBlock[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const last = blocks[blocks.length - 1];
    if (line.startsWith("## ")) blocks.push({ kind: "h2", text: line.slice(3) });
    else if (line.startsWith("- ")) {
      if (last?.kind === "ul") last.items.push(line.slice(2));
      else blocks.push({ kind: "ul", items: [line.slice(2)] });
    } else blocks.push({ kind: "p", text: line });
  }
  return blocks;
}
