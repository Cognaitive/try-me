import type { SupabaseClient } from "@supabase/supabase-js";

export type AdminAccess = {
  userId: string;
  email: string;
  isAdmin: boolean;
  at: number;
};

const TTL_MS = 5 * 60_000;
let cache: AdminAccess | null = null;

function parseAdminFlag(data: unknown): boolean | null {
  if (data == null) return null;
  try {
    const obj = typeof data === "string" ? (JSON.parse(data) as { isAdmin?: boolean }) : (data as { isAdmin?: boolean });
    if (typeof obj?.isAdmin === "boolean") return obj.isAdmin;
  } catch {
    return null;
  }
  if (typeof data === "boolean") return data;
  return null;
}

export function peekAdminAccess(userId?: string | null): AdminAccess | null {
  if (!cache) return null;
  if (userId && cache.userId !== userId) return null;
  if (Date.now() - cache.at > TTL_MS) return null;
  return cache;
}

export function clearAdminAccess() {
  cache = null;
}

export function rememberAdminAccess(next: Omit<AdminAccess, "at">) {
  cache = { ...next, at: Date.now() };
  return cache;
}

/** Cached admin allow-list check. Skips refreshSession unless the access token is near expiry. */
export async function resolveAdminAccess(
  supabase: SupabaseClient,
  opts?: { force?: boolean },
): Promise<AdminAccess | null> {
  const { data: sessionData } = await supabase.auth.getSession();
  const session = sessionData.session;
  if (!session?.user?.id) {
    clearAdminAccess();
    return null;
  }

  const cached = peekAdminAccess(session.user.id);
  if (!opts?.force && cached) return cached;

  const expMs = session.expires_at ? session.expires_at * 1000 : 0;
  if (expMs && expMs - Date.now() < 90_000) {
    await supabase.auth.refreshSession();
  }

  const { data, error } = await supabase.rpc("site_admin_me");
  let isAdmin = parseAdminFlag(data);
  if (error || isAdmin == null) {
    const { data: direct } = await supabase.rpc("site_is_admin");
    isAdmin = Boolean(direct);
  }

  return rememberAdminAccess({
    userId: session.user.id,
    email: session.user.email ?? "",
    isAdmin: Boolean(isAdmin),
  });
}
