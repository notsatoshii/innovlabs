// Give, list or end a learner's access to the paid online course
// (public.course_entitlement, migration 0014). Run from a developer machine
// with the service role key from .env.local; never in the browser or the
// container. This is the manual path until payments and the staff page exist.
//
//   npx tsx scripts/course/grant-access.ts list   <email>
//   npx tsx scripts/course/grant-access.ts grant  <email> [--courses spine0,DOC,spine2] [--days 365] [--note "pilot"]
//   npx tsx scripts/course/grant-access.ts revoke <email> [--id 12]
//
// --courses defaults to * (everything). --days leaves no end date when absent.
// revoke without --id ends every active grant of that learner.

import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function loadEnvLocal(): void {
  let raw = "";
  try {
    raw = readFileSync(".env.local", "utf8");
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

function flag(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v && !v.startsWith("--") ? v : null;
}

/** The course codes content is seeded under (course_content.course), or * for all. */
const COURSE_CODES = new Set(["*", "spine0", "spine2", "DOC", "RES", "DAT", "SAL", "CON", "MGT", "SMB"]);

async function findUserId(admin: SupabaseClient, email: string): Promise<string | null> {
  // The admin API has no lookup by email; page through (small user base).
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`user lookup failed: ${error.message}`);
    const hit = data.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function main(): Promise<void> {
  loadEnvLocal();
  const [action, rawEmail] = process.argv.slice(2);
  const email = (rawEmail ?? "").trim().toLowerCase();
  if (!["list", "grant", "revoke"].includes(action ?? "") || !email.includes("@")) {
    console.error("usage: list|grant|revoke <email> [--courses a,b] [--days n] [--note text] [--id n]");
    process.exit(2);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are needed in .env.local");
    process.exit(2);
  }
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const userId = await findUserId(admin, email);
  if (!userId) {
    console.error("no account with that email");
    process.exit(1);
  }

  if (action === "grant") {
    const courses = (flag("courses") ?? "*").split(",").map((c) => c.trim()).filter(Boolean);
    if (courses.length === 0 || courses.some((c) => !COURSE_CODES.has(c))) {
      console.error(`--courses takes ${[...COURSE_CODES].join(", ")} separated by commas`);
      process.exit(2);
    }
    const days = flag("days");
    const n = days === null ? null : Number(days);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 3650)) {
      console.error("--days takes a whole number from 1 to 3650");
      process.exit(2);
    }
    const { data, error } = await admin
      .from("course_entitlement")
      .insert({
        user_id: userId,
        courses,
        source: "grant",
        note: flag("note"),
        granted_by: "scripts/course/grant-access.ts",
        ends_at: n === null ? null : new Date(Date.now() + n * 86400000).toISOString(),
      })
      .select("id, courses, ends_at")
      .single();
    if (error) throw new Error(`grant failed: ${error.message}`);
    console.log(`granted: id ${data.id}, courses ${data.courses.join(",")}, ends ${data.ends_at ?? "never"}`);
    return;
  }

  if (action === "revoke") {
    const id = flag("id");
    let q = admin
      .from("course_entitlement")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", userId)
      .is("revoked_at", null);
    if (id !== null) q = q.eq("id", Number(id));
    const { data, error } = await q.select("id");
    if (error) throw new Error(`revoke failed: ${error.message}`);
    console.log(`revoked ${data?.length ?? 0} grant(s)`);
    return;
  }

  const { data, error } = await admin
    .from("course_entitlement")
    .select("id, courses, source, order_ref, note, starts_at, ends_at, revoked_at")
    .eq("user_id", userId)
    .order("id", { ascending: true });
  if (error) throw new Error(`list failed: ${error.message}`);
  if (!data || data.length === 0) {
    console.log("no grants (the free level only)");
    return;
  }
  const now = Date.now();
  for (const r of data) {
    const active = !r.revoked_at && Date.parse(r.starts_at) <= now && (!r.ends_at || Date.parse(r.ends_at) > now);
    console.log(
      `${active ? "active " : "ended  "} id ${r.id} | ${r.courses.join(",")} | ${r.source}${r.order_ref ? ` ${r.order_ref}` : ""} | ` +
        `ends ${r.ends_at ?? "never"}${r.revoked_at ? ` | revoked ${r.revoked_at}` : ""}${r.note ? ` | ${r.note}` : ""}`,
    );
  }
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
