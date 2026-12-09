import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function siteIsAdminBody(sql) {
  const after = sql.split(/create or replace function public\.site_is_admin/i)[1] || "";
  return after.split(/revoke all on function public\.site_is_admin/i)[0] || after;
}

test("fixed migration: site_is_admin uses allow-list and does not call require_admin", () => {
  const sql = readFileSync(
    resolve(root, "supabase/migrations/20261118100000_fix_site_is_admin_recursion.sql"),
    "utf8",
  );
  const body = siteIsAdminBody(sql);
  assert.match(body, /site\.admins/i);
  assert.doesNotMatch(body, /require_admin/i);
  assert.match(sql, /never wrap site_is_admin/i);
});

test("broken rejection_email revision documents the recursion hazard", () => {
  const sql = readFileSync(
    resolve(root, "supabase/migrations/20261117180000_rejection_email.sql"),
    "utf8",
  );
  // Historical: that migration introduced the wrapper — keep it for history, but the later
  // fix migration must be the effective definition (asserted above + live definition smoke).
  assert.match(siteIsAdminBody(sql), /require_admin/i);
});

test("SQL regression test file covers definition + allow-list behaviour", () => {
  const full = readFileSync(resolve(root, "supabase/tests/site_is_admin.sql"), "utf8");
  const def = readFileSync(resolve(root, "supabase/tests/site_is_admin_definition.sql"), "utf8");
  assert.match(full, /must not call require_admin/);
  assert.match(full, /admin\.allowlist@example\.com/);
  assert.match(full, /js_admin_list/);
  assert.match(full, /rollback/i);
  assert.match(def, /must not call require_admin/);
  assert.doesNotMatch(def, /insert into auth\.users/i);
});
